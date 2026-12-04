#!/usr/bin/env bash
# =============================================================================
#  Node.js deploy — pull, install (only if deps changed), build, pm2 reload
#  Lives in <repo>/.scripts/deploy.sh — the repo path is detected automatically.
#
#  Env overrides:
#    BRANCH        branch to deploy                       [main]
#    APP_NAME      pm2 process name                       [repo folder name]
#    START_SCRIPT  npm script pm2 runs on first start     [start]
#    LOW_MEMORY=1  stop the app during the build (servers with ≤2 GB RAM)
#    NODE_OPTIONS  default: --max-old-space-size=1536
#    FORCE=1       rebuild even if nothing changed
# =============================================================================
set -Eeuo pipefail

APP_DIR="${APP_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
BRANCH="${BRANCH:-main}"
APP_NAME="${APP_NAME:-$(basename "$APP_DIR")}"
START_SCRIPT="${START_SCRIPT:-start}"
LOW_MEMORY="${LOW_MEMORY:-0}"
FORCE="${FORCE:-0}"
export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=1536}"
export NODE_ENV=production
export PATH="$PATH:/usr/local/bin:/usr/bin"   # non-interactive SSH sessions have a minimal PATH

log() { printf '[%s] %s\n' "$(date '+%F %T')" "$*"; }
trap 'log "❌ Deploy FAILED at line $LINENO"' ERR

command -v pm2 >/dev/null || { log "pm2 not found (npm i -g pm2)"; exit 1; }
cd "$APP_DIR"
git config --global --get-all safe.directory 2>/dev/null | grep -qxF "$APP_DIR" \
    || git config --global --add safe.directory "$APP_DIR"

# ---- 1. code -----------------------------------------------------------------
log "Deploying $APP_NAME ($BRANCH) in $APP_DIR"
OLD=$(git rev-parse HEAD)
git fetch --prune origin "$BRANCH"
git checkout -q "$BRANCH" 2>/dev/null || git checkout -q -b "$BRANCH" "origin/$BRANCH"
git reset --hard "origin/$BRANCH"
NEW=$(git rev-parse HEAD)

if [[ "$OLD" == "$NEW" && "$FORCE" != "1" ]] && pm2 describe "$APP_NAME" >/dev/null 2>&1; then
    log "Already at ${NEW:0:7} and app is running — nothing to do (FORCE=1 to rebuild)"
    exit 0
fi
log "Code: ${OLD:0:7} → ${NEW:0:7}"

# ---- 2. dependencies (only when the lockfile changed) ------------------------
# NODE_ENV=production would skip devDependencies needed for the build, so override it here
if [[ ! -d node_modules ]] || ! git diff --quiet "$OLD" "$NEW" -- package.json package-lock.json; then
    log "Dependencies changed → npm ci"
    NODE_ENV=development npm ci --no-audit --no-fund
else
    log "Dependencies unchanged — skipping install"
fi

# ---- 3. build ----------------------------------------------------------------
if [[ "$LOW_MEMORY" == "1" ]]; then
    log "LOW_MEMORY=1 → stopping $APP_NAME during the build"
    pm2 stop "$APP_NAME" >/dev/null 2>&1 || true
fi
rm -rf node_modules/.cache
log "Building..."
timeout 900 npm run build --if-present

# ---- 4. (re)start ------------------------------------------------------------
if pm2 describe "$APP_NAME" >/dev/null 2>&1; then
    pm2 reload "$APP_NAME" --update-env          # zero-downtime in cluster mode
else
    pm2 start npm --name "$APP_NAME" -- run "$START_SCRIPT"
fi
pm2 save >/dev/null
pm2 describe "$APP_NAME" | grep -E 'status|uptime' | head -2 || true
log "✅ Deploy finished (${NEW:0:7})"
