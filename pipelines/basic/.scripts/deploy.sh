#!/usr/bin/env bash
# =============================================================================
#  Basic deploy — make the server's working tree match origin/<branch>
#  Lives in <repo>/.scripts/deploy.sh — the repo path is detected automatically.
#
#  Env overrides:  BRANCH (default: main)   APP_DIR (default: repo root)
#                  POST_DEPLOY  e.g. "sudo systemctl reload php8.3-fpm"
# =============================================================================
set -Eeuo pipefail

APP_DIR="${APP_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
BRANCH="${BRANCH:-main}"
POST_DEPLOY="${POST_DEPLOY:-}"

log() { printf '[%s] %s\n' "$(date '+%F %T')" "$*"; }
trap 'log "❌ Deploy FAILED at line $LINENO"' ERR

cd "$APP_DIR"
git config --global --get-all safe.directory 2>/dev/null | grep -qxF "$APP_DIR" \
    || git config --global --add safe.directory "$APP_DIR"

log "Deploying $BRANCH in $APP_DIR"
OLD=$(git rev-parse --short HEAD)
git fetch --prune origin "$BRANCH"
git checkout -q "$BRANCH" 2>/dev/null || git checkout -q -b "$BRANCH" "origin/$BRANCH"
# Discards local edits on the server — the repository is the source of truth.
# Untracked files (uploads, .env) are kept.
git reset --hard "origin/$BRANCH"
NEW=$(git rev-parse --short HEAD)

if [[ "$OLD" == "$NEW" ]]; then
    log "Already at $NEW — nothing changed"
else
    log "Updated $OLD → $NEW"
    git --no-pager log --oneline "$OLD..$NEW" | sed 's/^/    /'
fi

if [[ -n "$POST_DEPLOY" ]]; then
    log "Running: $POST_DEPLOY"
    bash -c "$POST_DEPLOY"
fi

log "✅ Deploy finished"
