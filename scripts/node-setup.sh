#!/usr/bin/env bash
# =============================================================================
#  Node.js setup — Node (NodeSource) + PM2 + Nginx reverse proxy
#                  + optional MySQL or MongoDB, on Ubuntu 22.04 / 24.04
#
#  Usage:
#    sudo ./node-setup.sh
#    sudo PROJECT_NAME=api DOMAIN=api.example.com APP_PORT=4000 ./node-setup.sh
#    sudo ./node-setup.sh --config examples/node.env
# =============================================================================
SCRIPT_DIR="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)"
# shellcheck source=lib/common.sh
source "$SCRIPT_DIR/lib/common.sh"

usage() {
    cat <<'EOF'
Node.js setup — Node + PM2 + Nginx (+ MySQL / MongoDB)

Usage: sudo ./node-setup.sh [--config FILE] [--yes]

Settings (environment variables or --config file):
  PROJECT_NAME    Folder /var/www/<name>, PM2 + nginx name       [myapp]
  DOMAIN          Nginx server_name; "_" = any                   [_]
  NODE_VERSION    Node.js major version                          [22]
  APP_PORT        Port the app listens on (localhost only)       [3000]
  DB_TYPE         mysql | mongodb | none                         [mysql]
  DB_NAME / DB_USER / DB_PASS   (password generated if empty)
  GIT_REPO_URL    Clone this repository
  GIT_BRANCH      Branch to clone
  ZIP_FILE_PATH   Extract this archive instead of git
  SQL_FILE_PATH   MySQL: .sql/.sql.gz to import | MongoDB: .json for mongoimport
  BUILD_CMD       Run after npm install, e.g. "npm run build"    [none]
  START_SCRIPT    npm script PM2 runs                            [start]
  ENABLE_SSL      yes = Let's Encrypt for DOMAIN                 [no]
  SSL_EMAIL       Email for Let's Encrypt
  SYSTEM_UPGRADE  yes = apt upgrade first                        [yes]
  APP_USER        Linux user that owns files and runs PM2        [sudo user]
EOF
}

parse_args "$@"
require_root
require_ubuntu

# ---------------------------------------------------------------- settings ---
: "${PROJECT_NAME:=myapp}"
: "${DOMAIN:=_}"
: "${NODE_VERSION:=22}"
: "${APP_PORT:=3000}"
: "${DB_TYPE:=mysql}"
: "${DB_NAME:=${PROJECT_NAME//[.-]/_}_db}"
: "${DB_USER:=${PROJECT_NAME//[.-]/_}_user}"
: "${DB_PASS:=}"
: "${GIT_REPO_URL:=}"
: "${GIT_BRANCH:=}"
: "${ZIP_FILE_PATH:=}"
: "${SQL_FILE_PATH:=}"
: "${BUILD_CMD:=}"
: "${START_SCRIPT:=start}"
: "${ENABLE_SSL:=no}"
: "${SSL_EMAIL:=}"
: "${SYSTEM_UPGRADE:=yes}"

require_slug PROJECT_NAME "$PROJECT_NAME"
[[ "$APP_PORT" =~ ^[0-9]+$ ]] || die "APP_PORT must be a number."
case "$DB_TYPE" in mysql|mongodb|none) ;; *) die "DB_TYPE must be mysql, mongodb or none." ;; esac
PROJECT_DIR="/var/www/$PROJECT_NAME"

if [[ "$DB_TYPE" != "none" ]]; then
    require_slug DB_NAME "$DB_NAME"
    require_slug DB_USER "$DB_USER"
    load_saved_var "$PROJECT_NAME" DB_PASS
    [[ -n "$DB_PASS" ]] || DB_PASS=$(random_password)
    require_safe_password DB_PASS "$DB_PASS"
fi

[[ "$APP_USER" == "root" ]] && warn "PM2 will run the app as root. Prefer running this script with sudo from a normal user."
APP_HOME=$(app_user_home)

info "Project: $PROJECT_NAME | Node $NODE_VERSION | port $APP_PORT | DB: $DB_TYPE | user: $APP_USER"
confirm "Continue?"

# ------------------------------------------------------------------ system ---
step "System packages"
apt_update
is_yes "$SYSTEM_UPGRADE" && { info "Upgrading packages (SYSTEM_UPGRADE=no to skip)..."; apt_upgrade; }
apt_install ca-certificates curl git unzip build-essential
ok "Base packages"

step "Node.js $NODE_VERSION + PM2"
install_node "$NODE_VERSION"
command -v pm2 >/dev/null 2>&1 || npm install -g pm2 >/dev/null 2>&1
ok "PM2 $(pm2 -v 2>/dev/null | tail -n1)"

step "Nginx"
install_nginx
allow_web_ports

# ---------------------------------------------------------------- database ---
DATABASE_URL=""
case "$DB_TYPE" in
mysql)
    step "MySQL"
    install_mysql
    mysql_create_db_user "$DB_NAME" "$DB_USER" "$DB_PASS"
    [[ -n "$SQL_FILE_PATH" ]] && mysql_import "$DB_NAME" "$SQL_FILE_PATH"
    DATABASE_URL="mysql://${DB_USER}:${DB_PASS}@127.0.0.1:3306/${DB_NAME}"
    ;;
mongodb)
    step "MongoDB 8.0"
    case "$OS_CODENAME" in jammy|noble) ;; *) die "MongoDB 8.0 packages exist for Ubuntu 22.04 (jammy) and 24.04 (noble) only." ;; esac
    if ! command -v mongod >/dev/null 2>&1; then
        apt_install gnupg
        curl -fsSL https://pgp.mongodb.com/server-8.0.asc | gpg --dearmor --yes -o /usr/share/keyrings/mongodb-server-8.0.gpg
        echo "deb [ arch=amd64,arm64 signed-by=/usr/share/keyrings/mongodb-server-8.0.gpg ] https://repo.mongodb.org/apt/ubuntu ${OS_CODENAME}/mongodb-org/8.0 multiverse" \
            >/etc/apt/sources.list.d/mongodb-org-8.0.list
        apt_update
        apt_install mongodb-org
    fi
    svc_enable_start mongod
    # Wait for mongod to accept connections
    for _ in {1..30}; do mongosh --quiet --eval 'db.runCommand({ping:1})' >/dev/null 2>&1 && break; sleep 1; done
    # Credentials are passed via env, never interpolated into JavaScript
    DB_NAME="$DB_NAME" DB_USER="$DB_USER" DB_PASS="$DB_PASS" mongosh --quiet --eval '
        const d = db.getSiblingDB(process.env.DB_NAME);
        const roles = [{ role: "readWrite", db: process.env.DB_NAME }];
        if (d.getUser(process.env.DB_USER)) {
            d.updateUser(process.env.DB_USER, { pwd: process.env.DB_PASS, roles });
        } else {
            d.createUser({ user: process.env.DB_USER, pwd: process.env.DB_PASS, roles });
        }' >/dev/null
    ok "MongoDB user '$DB_USER' on database '$DB_NAME'"
    warn "MongoDB auth enforcement is OFF by default. To enforce it set 'security.authorization: enabled' in /etc/mongod.conf (create an admin user first)."
    if [[ -n "$SQL_FILE_PATH" ]]; then
        [[ -f "$SQL_FILE_PATH" ]] || die "SQL_FILE_PATH not found: $SQL_FILE_PATH"
        array_flag=()
        # A file starting with '[' is a JSON array; otherwise one document per line
        [[ "$(head -c 1 "$SQL_FILE_PATH")" == "[" ]] && array_flag=(--jsonArray)
        mongoimport --quiet --db "$DB_NAME" --collection data "${array_flag[@]}" --file "$SQL_FILE_PATH"
        ok "Imported $SQL_FILE_PATH into $DB_NAME.data"
    fi
    DATABASE_URL="mongodb://${DB_USER}:${DB_PASS}@127.0.0.1:27017/${DB_NAME}?authSource=${DB_NAME}"
    ;;
esac

# ----------------------------------------------------------------- project ---
step "Project: $PROJECT_DIR"
prepare_project_dir "$PROJECT_DIR"

if ! fetch_project_source "$PROJECT_DIR"; then
    if [[ ! -f "$PROJECT_DIR/package.json" ]]; then
        info "No source given — creating a starter Express app"
        driver=""
        [[ "$DB_TYPE" == "mysql" ]] && driver=', "mysql2": "^3.11.0"'
        [[ "$DB_TYPE" == "mongodb" ]] && driver=', "mongodb": "^6.10.0"'
        cat >"$PROJECT_DIR/package.json" <<EOF
{
  "name": "${PROJECT_NAME,,}",
  "version": "1.0.0",
  "private": true,
  "main": "app.js",
  "scripts": {
    "start": "node --env-file=.env app.js"
  },
  "dependencies": {
    "express": "^4.21.0"${driver}
  }
}
EOF
        cat >"$PROJECT_DIR/app.js" <<'EOF'
// Starter app created by devops-quick-server — replace with your application.
const express = require('express');

const app = express();
const port = Number(process.env.PORT) || 3000;
const dbType = process.env.DB_TYPE || 'none';

async function checkDatabase() {
  if (dbType === 'mysql') {
    const mysql = require('mysql2/promise');
    const conn = await mysql.createConnection(process.env.DATABASE_URL);
    await conn.ping();
    await conn.end();
  } else if (dbType === 'mongodb') {
    const { MongoClient } = require('mongodb');
    const client = new MongoClient(process.env.DATABASE_URL, { serverSelectionTimeoutMS: 3000 });
    await client.connect();
    await client.db().command({ ping: 1 });
    await client.close();
  }
}

app.get('/health', async (_req, res) => {
  try {
    await checkDatabase();
    res.json({ status: 'ok', db: dbType });
  } catch (err) {
    res.status(503).json({ status: 'error', db: dbType, error: err.message });
  }
});

app.get('/', (_req, res) => {
  res.send(`<h1>${process.env.APP_NAME || 'App'} is live 🚀</h1>
<p>Node ${process.version} — health check: <a href="/health">/health</a></p>`);
});

app.listen(port, '127.0.0.1', () => console.log(`Listening on http://127.0.0.1:${port}`));
EOF
        chown "$APP_USER":www-data "$PROJECT_DIR"/package.json "$PROJECT_DIR"/app.js
        ok "Starter app created"
    else
        ok "Existing package.json kept"
    fi
fi

# .env: created once, never overwritten (your edits are safe on re-run)
if [[ ! -f "$PROJECT_DIR/.env" ]]; then
    {
        echo "APP_NAME=${PROJECT_NAME}"
        echo "NODE_ENV=production"
        echo "PORT=${APP_PORT}"
        echo "DB_TYPE=${DB_TYPE}"
        [[ -n "$DATABASE_URL" ]] && echo "DATABASE_URL=${DATABASE_URL}"
    } >"$PROJECT_DIR/.env"
    chown "$APP_USER":www-data "$PROJECT_DIR/.env"
    chmod 640 "$PROJECT_DIR/.env"
    ok ".env written (PORT, DATABASE_URL)"
else
    info ".env already exists — left untouched"
fi

step "Install & build"
cd "$PROJECT_DIR"
if [[ -f package-lock.json ]]; then run_as_app_user npm ci --no-audit --no-fund
else run_as_app_user npm install --no-audit --no-fund; fi
ok "Dependencies installed"
if [[ -n "$BUILD_CMD" ]]; then
    run_as_app_user bash -c "$BUILD_CMD"
    ok "Build: $BUILD_CMD"
fi

step "PM2"
if run_as_app_user pm2 describe "$PROJECT_NAME" >/dev/null 2>&1; then
    run_as_app_user pm2 restart "$PROJECT_NAME" --update-env >/dev/null
else
    run_as_app_user pm2 start npm --name "$PROJECT_NAME" --cwd "$PROJECT_DIR" -- run "$START_SCRIPT" >/dev/null
fi
run_as_app_user pm2 save >/dev/null
if has_systemd; then
    pm2 startup systemd -u "$APP_USER" --hp "$APP_HOME" >/dev/null
    ok "PM2 will restart '$PROJECT_NAME' on boot (pm2-$APP_USER.service)"
else
    warn "No systemd — PM2 boot startup not configured."
fi

# Give the app a few seconds and check it responds
for _ in {1..15}; do curl -fsS "http://127.0.0.1:${APP_PORT}" >/dev/null 2>&1 && break; sleep 1; done
if curl -fsS "http://127.0.0.1:${APP_PORT}" >/dev/null 2>&1; then
    ok "App responds on port $APP_PORT"
else
    warn "App is not answering on port $APP_PORT yet — check: sudo -u $APP_USER pm2 logs $PROJECT_NAME"
fi

# ------------------------------------------------------------------- nginx ---
step "Nginx reverse proxy"
nginx_proxy_site "$PROJECT_NAME" "$DOMAIN" "$APP_PORT"

SCHEME=http
if is_yes "$ENABLE_SSL"; then
    step "SSL (Let's Encrypt)"
    read -r -a domains <<<"$DOMAIN"
    if is_real_domain "${domains[0]:-}"; then
        obtain_letsencrypt "$SSL_EMAIL" "${domains[@]}"
        SCHEME=https
    else
        warn "ENABLE_SSL=yes but DOMAIN='$DOMAIN' is not a real domain — skipped."
    fi
fi

[[ "$DB_TYPE" != "none" ]] && save_vars "$PROJECT_NAME" PROJECT_DIR DB_TYPE DB_NAME DB_USER DB_PASS DATABASE_URL

HOST=$(is_real_domain "${DOMAIN%% *}" && echo "${DOMAIN%% *}" || server_ip)
summary \
    "URL"         "$SCHEME://$HOST" \
    "Project"     "$PROJECT_DIR" \
    "Node.js"     "$(node -v)" \
    "App port"    "$APP_PORT (localhost only, proxied by nginx)" \
    "Database"    "$([[ $DB_TYPE == none ]] && echo none || echo "$DB_TYPE / $DB_NAME")" \
    "DB user"     "$([[ $DB_TYPE == none ]] && echo - || echo "$DB_USER")" \
    "DB password" "$([[ $DB_TYPE == none ]] && echo - || echo "$DB_PASS")" \
    "Env file"    "$PROJECT_DIR/.env" \
    "PM2"         "sudo -u $APP_USER pm2 status | logs $PROJECT_NAME | restart $PROJECT_NAME"
