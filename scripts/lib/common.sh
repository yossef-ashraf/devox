#!/usr/bin/env bash
# =============================================================================
#  devops-quick-server — shared helpers
#  Sourced by every script in scripts/. Not meant to be executed directly.
# =============================================================================
# shellcheck disable=SC2034  # variables are consumed by the sourcing scripts

set -Eeuo pipefail

# ----------------------------------------------------------------------------
# Output
# ----------------------------------------------------------------------------
if [[ -t 1 ]]; then
    C_RESET=$'\033[0m'; C_BOLD=$'\033[1m'; C_RED=$'\033[31m'
    C_GREEN=$'\033[32m'; C_YELLOW=$'\033[33m'; C_BLUE=$'\033[34m'
else
    C_RESET=''; C_BOLD=''; C_RED=''; C_GREEN=''; C_YELLOW=''; C_BLUE=''
fi

STEP_NO=0
step() { STEP_NO=$((STEP_NO + 1)); printf '\n%s==> [%d] %s%s\n' "$C_BOLD$C_BLUE" "$STEP_NO" "$*" "$C_RESET"; }
info() { printf '    %s\n' "$*"; }
ok()   { printf '    %s✔ %s%s\n' "$C_GREEN" "$*" "$C_RESET"; }
warn() { printf '    %s⚠ %s%s\n' "$C_YELLOW" "$*" "$C_RESET" >&2; }
die()  { printf '\n%s✖ %s%s\n' "$C_RED" "$*" "$C_RESET" >&2; exit 1; }

on_error() {
    local code=$? line=$1 cmd=$2
    printf '\n%s✖ Failed (exit %d) at line %d: %s%s\n' "$C_RED" "$code" "$line" "$cmd" "$C_RESET" >&2
    printf '  The script is safe to re-run after fixing the problem.\n' >&2
    exit "$code"
}
trap 'on_error $LINENO "$BASH_COMMAND"' ERR

# ----------------------------------------------------------------------------
# Arguments & configuration
#   Precedence: --config file  >  environment variables  >  script defaults
# ----------------------------------------------------------------------------
# Usage in a script:   parse_args "$@"   (the script must define usage())
parse_args() {
    while [[ $# -gt 0 ]]; do
        case "$1" in
            -c|--config)
                [[ -n "${2:-}" ]] || die "--config needs a file path"
                [[ -f "$2" ]] || die "Config file not found: $2"
                set -a
                # shellcheck disable=SC1090
                source "$2"
                set +a
                shift 2 ;;
            -h|--help) usage; exit 0 ;;
            -y|--yes)  ASSUME_YES=yes; shift ;;
            *) die "Unknown argument: $1 (see --help)" ;;
        esac
    done
}

# confirm "message"  — skipped when ASSUME_YES=yes or stdin is not a terminal
confirm() {
    [[ "${ASSUME_YES:-no}" == "yes" || ! -t 0 ]] && return 0
    local reply
    read -r -p "    $1 [y/N] " reply
    [[ "$reply" =~ ^[Yy]$ ]] || die "Aborted by user."
}

is_yes() { [[ "${1,,}" =~ ^(1|y|yes|true|on)$ ]]; }

# ----------------------------------------------------------------------------
# Environment checks
# ----------------------------------------------------------------------------
require_root() {
    [[ $EUID -eq 0 ]] || die "Run as root:  sudo $0"
}

OS_ID=""; OS_CODENAME=""; OS_VERSION=""
require_ubuntu() {
    [[ -r /etc/os-release ]] || die "Cannot detect OS (/etc/os-release missing)."
    # shellcheck disable=SC1091
    . /etc/os-release
    OS_ID="${ID:-}"; OS_CODENAME="${VERSION_CODENAME:-}"; OS_VERSION="${VERSION_ID:-}"
    [[ "$OS_ID" == "ubuntu" ]] || die "Only Ubuntu is supported (detected: ${OS_ID:-unknown})."
    case "$OS_VERSION" in
        22.04|24.04) ;;
        *) warn "Tested on Ubuntu 22.04 / 24.04. Detected $OS_VERSION — continuing anyway." ;;
    esac
}

# Validate a slug used for paths, nginx files, service names
require_slug() {
    local name=$1 value=$2
    [[ "$value" =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ ]] \
        || die "$name='$value' is invalid. Use letters, digits, dot, dash, underscore."
}

# Passwords are written into SQL, PHP, .env and systemd files.
# Restricting the charset keeps every one of those safe without per-format escaping.
require_safe_password() {
    local name=$1 value=$2
    [[ ${#value} -ge 8 ]] || die "$name must be at least 8 characters."
    [[ "$value" =~ ^[A-Za-z0-9@%+=:,./_~^-]+$ ]] \
        || die "$name contains unsupported characters. Allowed: letters, digits and @ % + = : , . / _ ~ ^ -"
}

random_password() { LC_ALL=C tr -dc 'A-Za-z0-9' </dev/urandom | head -c "${1:-24}" || true; }

server_ip() {
    local ip
    ip=$(hostname -I 2>/dev/null | awk '{print $1}' || true)
    printf '%s' "${ip:-127.0.0.1}"
}

# User who invoked sudo (owner of project files). Falls back to root.
APP_USER="${APP_USER:-${SUDO_USER:-root}}"
app_user_home() { getent passwd "$APP_USER" | cut -d: -f6; }

run_as_app_user() {
    if [[ "$APP_USER" == "root" ]]; then "$@"; else sudo -u "$APP_USER" -H "$@"; fi
}

# ----------------------------------------------------------------------------
# Services — works with systemd and falls back to `service` (containers / WSL)
# ----------------------------------------------------------------------------
has_systemd() { [[ -d /run/systemd/system ]]; }

svc_enable_start() {
    local s
    for s in "$@"; do
        if has_systemd; then systemctl enable --now "$s" >/dev/null 2>&1 || systemctl restart "$s"
        else service "$s" start >/dev/null 2>&1 || service "$s" restart; fi
    done
}

svc_restart() {
    local s
    for s in "$@"; do
        if has_systemd; then systemctl restart "$s"; else service "$s" restart; fi
    done
}

svc_reload() {
    if has_systemd; then systemctl reload "$1"; else service "$1" reload; fi
}

svc_is_active() {
    if has_systemd; then systemctl is-active --quiet "$1"; else service "$1" status >/dev/null 2>&1; fi
}

# ----------------------------------------------------------------------------
# APT
# ----------------------------------------------------------------------------
export DEBIAN_FRONTEND=noninteractive
APT_UPDATED=no

apt_update() {
    apt-get update -q >/dev/null
    APT_UPDATED=yes
}

apt_install() {
    [[ "$APT_UPDATED" == "yes" ]] || apt_update
    apt-get install -y -q --no-install-recommends "$@" >/dev/null
}

apt_upgrade() {
    apt_update
    apt-get -y -q -o Dpkg::Options::="--force-confdef" -o Dpkg::Options::="--force-confold" upgrade >/dev/null
}

pkg_available() { apt-cache show "$1" >/dev/null 2>&1; }

# ----------------------------------------------------------------------------
# Nginx
# ----------------------------------------------------------------------------
install_nginx() {
    if ! command -v nginx >/dev/null 2>&1; then
        apt_install nginx
    fi
    svc_enable_start nginx
    ok "Nginx $(nginx -v 2>&1 | cut -d/ -f2)"
}

# nginx_enable_site <name>  — writes nothing, just links, tests and reloads
nginx_enable_site() {
    local name=$1
    ln -sf "/etc/nginx/sites-available/$name" "/etc/nginx/sites-enabled/$name"
    if [[ -e /etc/nginx/sites-enabled/default ]]; then
        rm -f /etc/nginx/sites-enabled/default
        info "Disabled the default Nginx site"
    fi
    nginx -t -q || die "Nginx config test failed for '$name' (errors above)."
    svc_reload nginx
    ok "Nginx site '$name' enabled"
}

# nginx_proxy_site <name> <server_name> <upstream_port> [cert] [key]
# HTTP-only when cert/key are omitted (certbot can upgrade it later).
nginx_proxy_site() {
    local name=$1 server_name=$2 port=$3 cert=${4:-} key=${5:-}
    local conf="/etc/nginx/sites-available/$name"

    # Shared WebSocket map, defined once for all sites
    if [[ ! -f /etc/nginx/conf.d/connection-upgrade.conf ]]; then
        cat >/etc/nginx/conf.d/connection-upgrade.conf <<'EOF'
# Managed by devops-quick-server — used by reverse-proxy sites for WebSockets
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}
EOF
    fi

    local proxy_block
    proxy_block=$(cat <<EOF
    client_max_body_size 64M;

    location / {
        proxy_pass http://127.0.0.1:${port};
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection \$connection_upgrade;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 300s;
        proxy_buffering off;
    }
EOF
)

    if [[ -n "$cert" ]]; then
        cat >"$conf" <<EOF
# Managed by devops-quick-server
server {
    listen 80;
    listen [::]:80;
    server_name ${server_name};
    return 301 https://\$host\$request_uri;
}

server {
    listen 443 ssl;
    listen [::]:443 ssl;
    server_name ${server_name};

    ssl_certificate     ${cert};
    ssl_certificate_key ${key};
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_session_cache shared:SSL:10m;

${proxy_block}
}
EOF
    else
        cat >"$conf" <<EOF
# Managed by devops-quick-server
server {
    listen 80;
    listen [::]:80;
    server_name ${server_name};

${proxy_block}
}
EOF
    fi
    nginx_enable_site "$name"
}

# ----------------------------------------------------------------------------
# SSL
# ----------------------------------------------------------------------------
# A "real" domain is something certbot can validate (not "_", not an IP)
is_real_domain() {
    local d=${1:-}
    [[ -n "$d" && "$d" != "_" && "$d" == *.* && ! "$d" =~ ^[0-9.]+$ ]]
}

# obtain_letsencrypt <email> <domain> [domain...]  — edits nginx + adds redirect
obtain_letsencrypt() {
    local email=$1; shift
    local args=() d
    for d in "$@"; do args+=(-d "$d"); done
    command -v certbot >/dev/null 2>&1 || apt_install certbot python3-certbot-nginx
    local email_args=(--register-unsafely-without-email)
    [[ -n "$email" ]] && email_args=(-m "$email")
    # explicit "|| return 1": callers may use this inside `if`, where set -e is suspended
    certbot --nginx --non-interactive --agree-tos --redirect --keep-until-expiring \
        "${email_args[@]}" "${args[@]}" || return 1
    ok "Let's Encrypt certificate installed for: $*"
}

# self_signed_cert <name> <common_name>  → sets SSL_CERT / SSL_KEY
self_signed_cert() {
    local name=$1 cn=$2 dir="/etc/ssl/$1"
    mkdir -p "$dir"
    SSL_CERT="$dir/selfsigned.crt"; SSL_KEY="$dir/selfsigned.key"
    if [[ ! -f "$SSL_CERT" ]]; then
        openssl req -x509 -nodes -days 825 -newkey rsa:2048 \
            -keyout "$SSL_KEY" -out "$SSL_CERT" -subj "/CN=${cn}" \
            -addext "subjectAltName=IP:$(server_ip)" >/dev/null 2>&1
        chmod 600 "$SSL_KEY"
    fi
    ok "Self-signed certificate: $SSL_CERT (browsers will show a warning)"
}

# ----------------------------------------------------------------------------
# Firewall
# ----------------------------------------------------------------------------
ssh_port() {
    local p
    p=$(sshd -T 2>/dev/null | awk '/^port /{print $2}' | head -n1 || true)
    printf '%s' "${p:-22}"
}

# allow_web_ports — opens 80/443 only if ufw is already active (never locks you out)
allow_web_ports() {
    command -v ufw >/dev/null 2>&1 || return 0
    if ufw status 2>/dev/null | grep "Status: active" >/dev/null; then
        ufw allow 'Nginx Full' >/dev/null
        ok "Firewall: allowed HTTP/HTTPS"
    fi
}

# ----------------------------------------------------------------------------
# MySQL (root authenticates via auth_socket — Ubuntu default; no root password)
# ----------------------------------------------------------------------------
install_mysql() {
    command -v mysqld >/dev/null 2>&1 || apt_install mysql-server
    svc_enable_start mysql
    ok "MySQL $(mysqld --version | awk '{print $3}')"
}

mysql_root() {
    if [[ -n "${MYSQL_ROOT_PASS:-}" ]]; then
        MYSQL_PWD="$MYSQL_ROOT_PASS" mysql -uroot "$@"
    else
        mysql -uroot "$@"
    fi
}

# mysql_create_db_user <db> <user> <password> — idempotent (also resets password)
mysql_create_db_user() {
    local db=$1 user=$2 pass=$3
    mysql_root -e "SELECT 1" >/dev/null 2>&1 || die \
        "Cannot log in to MySQL as root. If you set a root password earlier, export MYSQL_ROOT_PASS=..."
    mysql_root <<SQL
CREATE DATABASE IF NOT EXISTS \`${db}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS '${user}'@'localhost' IDENTIFIED BY '${pass}';
ALTER USER '${user}'@'localhost' IDENTIFIED BY '${pass}';
GRANT ALL PRIVILEGES ON \`${db}\`.* TO '${user}'@'localhost';
FLUSH PRIVILEGES;
SQL
    ok "MySQL database '${db}' and user '${user}' ready"
}

# mysql_import <db> <file.sql|file.sql.gz>
mysql_import() {
    local db=$1 file=$2
    [[ -f "$file" ]] || { warn "SQL file not found: $file — skipping import"; return 0; }
    info "Importing $file into '$db' ..."
    case "$file" in
        *.gz) gunzip -c "$file" | mysql_root "$db" ;;
        *)    mysql_root "$db" <"$file" ;;
    esac
    ok "Database imported"
}

# ----------------------------------------------------------------------------
# Node.js (NodeSource)
# ----------------------------------------------------------------------------
install_node() {
    local major=$1
    if command -v node >/dev/null 2>&1 && [[ "$(node -v | sed 's/^v//; s/\..*//')" == "$major" ]]; then
        ok "Node.js $(node -v) already installed"
        return 0
    fi
    apt_install ca-certificates curl gnupg
    local setup; setup=$(mktemp)
    curl -fsSL "https://deb.nodesource.com/setup_${major}.x" -o "$setup"
    bash "$setup" >/dev/null 2>&1
    rm -f "$setup"
    apt-get install -y -q nodejs >/dev/null
    ok "Node.js $(node -v), npm $(npm -v)"
}

# ----------------------------------------------------------------------------
# Project source: git → zip → nothing (caller writes a placeholder)
#   Uses: GIT_REPO_URL, GIT_BRANCH, ZIP_FILE_PATH
#   Returns 0 when code was fetched, 1 when the caller should create a default app
# ----------------------------------------------------------------------------
prepare_project_dir() {
    local dir=$1
    mkdir -p "$dir"
    chown "$APP_USER":www-data "$dir"
}

fetch_project_source() {
    local dest=$1

    if [[ -n "${GIT_REPO_URL:-}" ]]; then
        command -v git >/dev/null 2>&1 || apt_install git
        if [[ -d "$dest/.git" ]]; then
            info "Repository already cloned — pulling latest changes"
            run_as_app_user git -C "$dest" pull --ff-only
        elif [[ -z "$(ls -A "$dest" 2>/dev/null)" ]]; then
            local branch_args=()
            [[ -n "${GIT_BRANCH:-}" ]] && branch_args=(-b "$GIT_BRANCH")
            run_as_app_user git clone "${branch_args[@]}" "$GIT_REPO_URL" "$dest" \
                || die "git clone failed. Private repo? Set up a deploy key: docs/git/ssh-deploy-keys.md"
        else
            warn "$dest is not empty and not a git repo — skipping clone"
        fi
        ok "Source from git: $GIT_REPO_URL ${GIT_BRANCH:+($GIT_BRANCH)}"
        return 0
    fi

    if [[ -n "${ZIP_FILE_PATH:-}" ]]; then
        [[ -f "$ZIP_FILE_PATH" ]] || die "ZIP_FILE_PATH not found: $ZIP_FILE_PATH"
        command -v unzip >/dev/null 2>&1 || apt_install unzip
        local tmp src; tmp=$(mktemp -d)
        unzip -q "$ZIP_FILE_PATH" -d "$tmp"
        src="$tmp"
        # If the archive wraps everything in a single folder, use its contents
        if [[ $(find "$tmp" -mindepth 1 -maxdepth 1 | wc -l) -eq 1 ]] && [[ -d "$(find "$tmp" -mindepth 1 -maxdepth 1)" ]]; then
            src=$(find "$tmp" -mindepth 1 -maxdepth 1)
        fi
        cp -a "$src"/. "$dest"/          # includes dotfiles (.env, .htaccess)
        rm -rf "$tmp"
        chown -R "$APP_USER":www-data "$dest"
        ok "Source extracted from $ZIP_FILE_PATH"
        return 0
    fi

    return 1
}

# ----------------------------------------------------------------------------
# Credentials: stored root-only so re-runs reuse generated passwords
# ----------------------------------------------------------------------------
STATE_DIR=/root/.devops-quick-server

# load_saved_var <project> <VAR>  — fills VAR from a previous run if it is empty
load_saved_var() {
    local project=$1 var=$2 file="$STATE_DIR/$1.env"
    [[ -z "${!var:-}" && -f "$file" ]] || return 0
    local val
    val=$(grep -E "^${var}=" "$file" | tail -n1 | cut -d= -f2- || true)
    [[ -n "$val" ]] && printf -v "$var" '%s' "$val" && info "Reusing saved $var from $file"
    return 0
}

# save_vars <project> VAR1 VAR2 ...
save_vars() {
    local project=$1; shift
    mkdir -p "$STATE_DIR"; chmod 700 "$STATE_DIR"
    local file="$STATE_DIR/$project.env" v
    {
        echo "# Generated by devops-quick-server on $(date -u +%FT%TZ)"
        for v in "$@"; do printf '%s=%s\n' "$v" "${!v:-}"; done
    } >"$file"
    chmod 600 "$file"
    CREDENTIALS_FILE=$file
}

# summary "Key" "Value" ...
summary() {
    printf '\n%s%s══════════════════════════════════════════════════════%s\n' "$C_BOLD" "$C_GREEN" "$C_RESET"
    printf '%s  ✔ Done%s\n' "$C_BOLD$C_GREEN" "$C_RESET"
    printf '%s%s══════════════════════════════════════════════════════%s\n' "$C_BOLD" "$C_GREEN" "$C_RESET"
    while [[ $# -ge 2 ]]; do
        printf '  %-18s %s\n' "$1:" "$2"
        shift 2
    done
    [[ -n "${CREDENTIALS_FILE:-}" ]] && printf '\n  Credentials saved to %s (root only)\n' "$CREDENTIALS_FILE"
    echo
}
