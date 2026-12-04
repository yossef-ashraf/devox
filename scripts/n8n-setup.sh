#!/usr/bin/env bash
# =============================================================================
#  n8n setup — n8n (npm) as a systemd service behind Nginx with HTTPS
#              Database: SQLite (default) or PostgreSQL. Ubuntu 22.04 / 24.04
#
#  Usage:
#    sudo DOMAIN=n8n.example.com SSL_EMAIL=you@example.com ./n8n-setup.sh
#    sudo ./n8n-setup.sh                   # no domain → self-signed HTTPS on the server IP
#    sudo ./n8n-setup.sh --config examples/n8n.env
#
#  Note: current n8n releases support only SQLite and PostgreSQL
#  (MongoDB was removed, MySQL/MariaDB are deprecated).
# =============================================================================
SCRIPT_DIR="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)"
# shellcheck source=lib/common.sh
source "$SCRIPT_DIR/lib/common.sh"

usage() {
    cat <<'EOF'
n8n setup — systemd service + Nginx + HTTPS

Usage: sudo ./n8n-setup.sh [--config FILE] [--yes]

Settings (environment variables or --config file):
  DOMAIN          Public domain (Let's Encrypt). Empty = self-signed on server IP
  SSL_EMAIL       Email for Let's Encrypt
  N8N_VERSION     npm version / tag                              [latest]
  N8N_PORT        Internal port (bound to 127.0.0.1)             [5678]
  NODE_VERSION    Node.js major version                          [22]
  DB_TYPE         sqlite | postgres                              [sqlite]
  DB_NAME / DB_USER / DB_PASS   PostgreSQL only (password generated if empty)
  TIMEZONE        GENERIC_TIMEZONE for schedules                 [system tz or UTC]
  SYSTEM_UPGRADE  yes = apt upgrade first                        [yes]
EOF
}

parse_args "$@"
require_root
require_ubuntu
has_systemd || die "n8n is installed as a systemd service — systemd is required."

# ---------------------------------------------------------------- settings ---
: "${DOMAIN:=}"
: "${SSL_EMAIL:=}"
: "${N8N_VERSION:=latest}"
: "${N8N_PORT:=5678}"
: "${NODE_VERSION:=22}"
: "${DB_TYPE:=sqlite}"
: "${DB_NAME:=n8n}"
: "${DB_USER:=n8n}"
: "${DB_PASS:=}"
: "${TIMEZONE:=$(cat /etc/timezone 2>/dev/null || echo UTC)}"
: "${SYSTEM_UPGRADE:=yes}"

case "$DB_TYPE" in
    sqlite|postgres) ;;
    mysql|mongodb) die "n8n no longer supports $DB_TYPE. Use DB_TYPE=sqlite (simple) or DB_TYPE=postgres (production)." ;;
    *) die "DB_TYPE must be sqlite or postgres." ;;
esac

N8N_USER=n8n
N8N_HOME=/var/lib/n8n
ENV_FILE=/etc/n8n/n8n.env
STATE_NAME=n8n

if [[ "$DB_TYPE" == "postgres" ]]; then
    require_slug DB_NAME "$DB_NAME"; require_slug DB_USER "$DB_USER"
    load_saved_var "$STATE_NAME" DB_PASS
    [[ -n "$DB_PASS" ]] || DB_PASS=$(random_password)
    require_safe_password DB_PASS "$DB_PASS"
fi

if is_real_domain "$DOMAIN"; then PUBLIC_HOST=$DOMAIN; else PUBLIC_HOST=$(server_ip); DOMAIN=""; fi
info "n8n $N8N_VERSION | https://$PUBLIC_HOST | DB: $DB_TYPE | tz: $TIMEZONE"
confirm "Continue?"

# ------------------------------------------------------------------ system ---
step "System packages"
apt_update
is_yes "$SYSTEM_UPGRADE" && { info "Upgrading packages (SYSTEM_UPGRADE=no to skip)..."; apt_upgrade; }
apt_install ca-certificates curl openssl build-essential python3
ok "Base packages"

step "Node.js $NODE_VERSION"
install_node "$NODE_VERSION"

step "Nginx"
install_nginx
allow_web_ports

if [[ "$DB_TYPE" == "postgres" ]]; then
    step "PostgreSQL"
    command -v psql >/dev/null 2>&1 || apt_install postgresql
    svc_enable_start postgresql
    sudo -u postgres psql -v ON_ERROR_STOP=1 -q <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${DB_USER}') THEN
    CREATE ROLE "${DB_USER}" LOGIN PASSWORD '${DB_PASS}';
  ELSE
    ALTER ROLE "${DB_USER}" WITH LOGIN PASSWORD '${DB_PASS}';
  END IF;
END
\$\$;
SQL
    if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='${DB_NAME}'" | grep 1 >/dev/null; then
        sudo -u postgres createdb -O "$DB_USER" "$DB_NAME"
    fi
    ok "PostgreSQL database '$DB_NAME' owned by '$DB_USER'"
fi

# --------------------------------------------------------------------- n8n ---
step "n8n user and data folder"
id "$N8N_USER" >/dev/null 2>&1 || useradd --system --home-dir "$N8N_HOME" --create-home --shell /usr/sbin/nologin "$N8N_USER"
mkdir -p "$N8N_HOME" /etc/n8n
chown -R "$N8N_USER":"$N8N_USER" "$N8N_HOME"
ok "System user '$N8N_USER' (home $N8N_HOME) — n8n never runs as root"

step "Install n8n@$N8N_VERSION"
npm install -g "n8n@${N8N_VERSION}" --no-audit --no-fund >/dev/null 2>&1 \
    || die "npm install n8n failed. Check RAM (n8n needs ~2 GB to install — add swap with server-bootstrap.sh)."
N8N_BIN=$(command -v n8n)
# Run as the n8n user so root doesn't get a stray ~/.n8n folder
ok "n8n $(sudo -u "$N8N_USER" -H "$N8N_BIN" --version 2>/dev/null | tail -n1 || true) at $N8N_BIN"

step "Configuration ($ENV_FILE)"
# Keep the encryption key across re-runs — losing it makes saved credentials unreadable
ENCRYPTION_KEY=""
[[ -f "$ENV_FILE" ]] && ENCRYPTION_KEY=$(grep -E '^N8N_ENCRYPTION_KEY=' "$ENV_FILE" | cut -d= -f2- || true)
[[ -n "$ENCRYPTION_KEY" ]] || ENCRYPTION_KEY=$(openssl rand -hex 32)

{
    echo "# Managed by devops-quick-server — edit, then: sudo systemctl restart n8n"
    echo "N8N_HOST=${PUBLIC_HOST}"
    echo "N8N_PORT=${N8N_PORT}"
    echo "N8N_LISTEN_ADDRESS=127.0.0.1"
    echo "N8N_PROTOCOL=https"
    echo "WEBHOOK_URL=https://${PUBLIC_HOST}/"
    echo "N8N_PROXY_HOPS=1"
    echo "N8N_ENCRYPTION_KEY=${ENCRYPTION_KEY}"
    echo "GENERIC_TIMEZONE=${TIMEZONE}"
    echo "N8N_RUNNERS_ENABLED=true"
    echo "N8N_ENFORCE_SETTINGS_FILE_PERMISSIONS=true"
    echo "EXECUTIONS_DATA_PRUNE=true"
    echo "EXECUTIONS_DATA_MAX_AGE=336"
    if [[ "$DB_TYPE" == "postgres" ]]; then
        echo "DB_TYPE=postgresdb"
        echo "DB_POSTGRESDB_HOST=127.0.0.1"
        echo "DB_POSTGRESDB_PORT=5432"
        echo "DB_POSTGRESDB_DATABASE=${DB_NAME}"
        echo "DB_POSTGRESDB_USER=${DB_USER}"
        echo "DB_POSTGRESDB_PASSWORD=${DB_PASS}"
    else
        echo "DB_TYPE=sqlite"
    fi
} >"$ENV_FILE"
chown root:"$N8N_USER" "$ENV_FILE"
chmod 640 "$ENV_FILE"
ok "Environment written (encryption key preserved across runs)"

step "systemd service"
cat >/etc/systemd/system/n8n.service <<EOF
# Managed by devops-quick-server
[Unit]
Description=n8n workflow automation
After=network-online.target $( [[ "$DB_TYPE" == "postgres" ]] && echo postgresql.service )
Wants=network-online.target

[Service]
Type=simple
User=${N8N_USER}
Group=${N8N_USER}
WorkingDirectory=${N8N_HOME}
Environment=HOME=${N8N_HOME}
Environment=NODE_ENV=production
EnvironmentFile=${ENV_FILE}
ExecStart=${N8N_BIN} start
Restart=always
RestartSec=5
# Hardening
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable n8n >/dev/null 2>&1
systemctl restart n8n

info "Waiting for n8n to start..."
for _ in {1..60}; do curl -fsS "http://127.0.0.1:${N8N_PORT}/healthz" >/dev/null 2>&1 && break; sleep 2; done
if curl -fsS "http://127.0.0.1:${N8N_PORT}/healthz" >/dev/null 2>&1; then ok "n8n is healthy"
else warn "n8n did not answer /healthz yet — check: journalctl -u n8n -f"; fi

# ------------------------------------------------------------- nginx + ssl ---
step "Nginx + HTTPS"
SSL_KIND="self-signed"
if [[ -n "$DOMAIN" ]]; then
    nginx_proxy_site n8n "$DOMAIN" "$N8N_PORT"
    if obtain_letsencrypt "$SSL_EMAIL" "$DOMAIN"; then
        SSL_KIND="Let's Encrypt"
    else
        warn "Let's Encrypt failed (DNS not pointing here? port 80 closed?) — falling back to self-signed."
        self_signed_cert n8n "$DOMAIN"
        nginx_proxy_site n8n "$DOMAIN" "$N8N_PORT" "$SSL_CERT" "$SSL_KEY"
    fi
else
    self_signed_cert n8n "$PUBLIC_HOST"
    nginx_proxy_site n8n "_" "$N8N_PORT" "$SSL_CERT" "$SSL_KEY"
fi

[[ "$DB_TYPE" == "postgres" ]] && save_vars "$STATE_NAME" DB_NAME DB_USER DB_PASS

summary \
    "URL"            "https://$PUBLIC_HOST  (create the owner account on first visit)" \
    "Certificate"    "$SSL_KIND" \
    "Database"       "$DB_TYPE$([[ $DB_TYPE == postgres ]] && echo " / $DB_NAME (user $DB_USER)")" \
    "Data folder"    "$N8N_HOME/.n8n" \
    "Config"         "$ENV_FILE" \
    "Logs"           "journalctl -u n8n -f" \
    "Update n8n"     "sudo npm i -g n8n@latest && sudo systemctl restart n8n"

warn "Back up $ENV_FILE (N8N_ENCRYPTION_KEY) — without it saved credentials cannot be decrypted."
