#!/usr/bin/env bash
# =============================================================================
#  Laravel deploy — pull, composer, assets, maintenance mode, migrate, cache
#  Lives in <repo>/.scripts/deploy.sh — the repo path is detected automatically.
#
#  Env overrides:
#    BRANCH            branch to deploy                              [main]
#    PHP               php binary                                    [php]
#    BYPASS_SECRET     lets you browse during maintenance: https://site/<secret>
#    PHP_FPM_SERVICE   e.g. php8.3-fpm → reloaded to clear OPcache
#                      (needs passwordless sudo for: systemctl reload php8.3-fpm)
#    SKIP_ASSETS=1     don't run npm build
# =============================================================================
set -Eeuo pipefail

APP_DIR="${APP_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
BRANCH="${BRANCH:-main}"
PHP="${PHP:-php}"
BYPASS_SECRET="${BYPASS_SECRET:-}"
PHP_FPM_SERVICE="${PHP_FPM_SERVICE:-}"
SKIP_ASSETS="${SKIP_ASSETS:-0}"
export PATH="$PATH:/usr/local/bin:/usr/bin"

cd "$APP_DIR"
mkdir -p storage/logs
LOG_FILE="storage/logs/deploy.log"
log() { printf '[%s] %s\n' "$(date '+%F %T')" "$*" | tee -a "$LOG_FILE"; }

IN_MAINTENANCE=0
on_error() {
    log "❌ Deploy FAILED at line $1"
    if [[ "$IN_MAINTENANCE" == "1" ]]; then
        log "⚠ The site is still in MAINTENANCE MODE (left down on purpose: code/DB may be half-updated)."
        log "   Fix the problem and re-run this script, or bring it up manually: $PHP artisan up"
    fi
}
trap 'on_error $LINENO' ERR

[[ -f artisan ]] || { log "No artisan file in $APP_DIR"; exit 1; }
[[ -f .env ]]    || { log "Missing .env in $APP_DIR — create it before the first deploy"; exit 1; }
git config --global --get-all safe.directory 2>/dev/null | grep -qxF "$APP_DIR" \
    || git config --global --add safe.directory "$APP_DIR"

# ---- 1. code -----------------------------------------------------------------
log "Deploying $BRANCH in $APP_DIR"
OLD=$(git rev-parse HEAD)
git fetch --prune origin "$BRANCH"
git checkout -q "$BRANCH" 2>/dev/null || git checkout -q -b "$BRANCH" "origin/$BRANCH"
git reset --hard "origin/$BRANCH"
git submodule update --init --recursive
NEW=$(git rev-parse HEAD)
log "Code: ${OLD:0:7} → ${NEW:0:7}"

# ---- 2. dependencies + assets (site still online) -----------------------------
log "composer install"
composer install --no-dev --no-interaction --prefer-dist --optimize-autoloader --no-progress

if [[ "$SKIP_ASSETS" != "1" && -f package.json ]]; then
    log "npm ci && npm run build"
    npm ci --no-audit --no-fund
    npm run build
fi

# ---- 3. maintenance window (as short as possible) -----------------------------
down_args=(--retry=15)
[[ -n "$BYPASS_SECRET" ]] && down_args+=(--secret="$BYPASS_SECRET")
"$PHP" artisan down "${down_args[@]}"
IN_MAINTENANCE=1
log "Maintenance mode ON"

log "Migrating database"
"$PHP" artisan migrate --force

log "Rebuilding caches"
"$PHP" artisan optimize:clear >/dev/null
"$PHP" artisan optimize                       # config + routes + views (+ events on Laravel 11+)
"$PHP" artisan storage:link >/dev/null 2>&1 || true

"$PHP" artisan up
IN_MAINTENANCE=0
log "Maintenance mode OFF"

# ---- 4. reload long-running processes ----------------------------------------
"$PHP" artisan queue:restart                  # workers pick up the new code after their current job
if [[ -n "$PHP_FPM_SERVICE" ]]; then
    sudo -n systemctl reload "$PHP_FPM_SERVICE" && log "Reloaded $PHP_FPM_SERVICE (OPcache cleared)" \
        || log "⚠ Could not reload $PHP_FPM_SERVICE (needs passwordless sudo)"
fi

log "✅ Deploy finished (${NEW:0:7})"
