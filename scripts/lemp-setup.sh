#!/usr/bin/env bash
# =============================================================================
#  LEMP setup — Nginx + MySQL + PHP-FPM (+ Composer) on Ubuntu 22.04 / 24.04
#
#  Deploys a PHP project (plain PHP, WordPress, Laravel) from git, a ZIP file,
#  or creates a placeholder page. Optional SQL import and Let's Encrypt SSL.
#
#  Usage:
#    sudo ./lemp-setup.sh                                   # all defaults
#    sudo PROJECT_NAME=shop DOMAIN=shop.example.com ./lemp-setup.sh
#    sudo ./lemp-setup.sh --config examples/lemp.env
#
#  Re-running is safe: existing packages, databases and users are reused.
# =============================================================================
SCRIPT_DIR="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)"
# shellcheck source=lib/common.sh
source "$SCRIPT_DIR/lib/common.sh"

usage() {
    cat <<'EOF'
LEMP setup — Nginx + MySQL + PHP-FPM

Usage: sudo ./lemp-setup.sh [--config FILE] [--yes]

Settings (environment variables or --config file):
  PROJECT_NAME     Folder /var/www/<name> and nginx site name     [myproject]
  DOMAIN           Server name(s), space separated; "_" = any     [_]
  PHP_VERSION      PHP version                                    [8.3]
  WEB_ROOT         Sub-folder served by nginx ("public" for Laravel; auto-detected)
  DB_NAME          Database name ("" with SKIP_DB=yes)            [<project>_db]
  DB_USER          Database user                                  [<project>_user]
  DB_PASS          Database password (generated if empty)
  SKIP_DB          yes = don't install MySQL                      [no]
  GIT_REPO_URL     Clone this repository into the project folder
  GIT_BRANCH       Branch to clone                                [repo default]
  ZIP_FILE_PATH    Extract this archive instead of git
  SQL_FILE_PATH    Import this .sql / .sql.gz after creating the DB
  INSTALL_COMPOSER yes/no                                         [yes]
  ENABLE_SSL       yes = request Let's Encrypt for DOMAIN         [no]
  SSL_EMAIL        Email for Let's Encrypt expiry notices
  SYSTEM_UPGRADE   yes = apt upgrade first                        [yes]
  MYSQL_ROOT_PASS  Only if MySQL root already has a password
EOF
}

parse_args "$@"
require_root
require_ubuntu

# ---------------------------------------------------------------- settings ---
: "${PROJECT_NAME:=myproject}"
: "${DOMAIN:=_}"
: "${PHP_VERSION:=8.3}"
: "${WEB_ROOT:=}"
: "${SKIP_DB:=no}"
: "${DB_NAME:=${PROJECT_NAME//[.-]/_}_db}"
: "${DB_USER:=${PROJECT_NAME//[.-]/_}_user}"
: "${DB_PASS:=}"
: "${GIT_REPO_URL:=}"
: "${GIT_BRANCH:=}"
: "${ZIP_FILE_PATH:=}"
: "${SQL_FILE_PATH:=}"
: "${INSTALL_COMPOSER:=yes}"
: "${ENABLE_SSL:=no}"
: "${SSL_EMAIL:=}"
: "${SYSTEM_UPGRADE:=yes}"

require_slug PROJECT_NAME "$PROJECT_NAME"
PROJECT_DIR="/var/www/$PROJECT_NAME"
PHP_FPM_SOCK="/run/php/php${PHP_VERSION}-fpm.sock"

if ! is_yes "$SKIP_DB"; then
    require_slug DB_NAME "$DB_NAME"
    require_slug DB_USER "$DB_USER"
    load_saved_var "$PROJECT_NAME" DB_PASS
    [[ -n "$DB_PASS" ]] || DB_PASS=$(random_password)
    require_safe_password DB_PASS "$DB_PASS"
fi

[[ "$APP_USER" == "root" ]] && warn "Running as root directly — project files will be owned by root. Prefer: sudo from a normal user."

info "Project: $PROJECT_NAME  |  PHP $PHP_VERSION  |  Domain: $DOMAIN  |  Owner: $APP_USER"
confirm "Continue?"

# ------------------------------------------------------------------ system ---
step "System packages"
apt_update
is_yes "$SYSTEM_UPGRADE" && { info "Upgrading packages (set SYSTEM_UPGRADE=no to skip)..."; apt_upgrade; }
apt_install ca-certificates curl unzip git software-properties-common
ok "Base packages"

step "Nginx"
install_nginx
allow_web_ports

if ! is_yes "$SKIP_DB"; then
    step "MySQL"
    install_mysql
    mysql_create_db_user "$DB_NAME" "$DB_USER" "$DB_PASS"
fi

step "PHP $PHP_VERSION"
if ! pkg_available "php${PHP_VERSION}-fpm"; then
    info "php${PHP_VERSION} not in Ubuntu repos — adding ppa:ondrej/php"
    add-apt-repository -y ppa:ondrej/php >/dev/null
    apt_update
    pkg_available "php${PHP_VERSION}-fpm" || die "PHP $PHP_VERSION is not available for this Ubuntu release."
fi
PHP_EXTS=(fpm cli common mysql curl gd xml mbstring zip intl bcmath opcache)
apt_install "${PHP_EXTS[@]/#/php${PHP_VERSION}-}"
svc_enable_start "php${PHP_VERSION}-fpm"
ok "PHP $(php"${PHP_VERSION}" -r 'echo PHP_VERSION;') with: ${PHP_EXTS[*]}"

if is_yes "$INSTALL_COMPOSER"; then
    step "Composer"
    if command -v composer >/dev/null 2>&1; then
        ok "Composer already installed ($(composer --version 2>/dev/null | awk '{print $3}'))"
    else
        tmp=$(mktemp -d)
        expected=$(curl -fsSL https://composer.github.io/installer.sig)
        curl -fsSL https://getcomposer.org/installer -o "$tmp/composer-setup.php"
        actual=$(php -r "echo hash_file('sha384', '$tmp/composer-setup.php');")
        [[ "$expected" == "$actual" ]] || die "Composer installer checksum mismatch."
        php "$tmp/composer-setup.php" --quiet --install-dir=/usr/local/bin --filename=composer
        rm -rf "$tmp"
        ok "Composer $(composer --version 2>/dev/null | awk '{print $3}') (checksum verified)"
    fi
fi

# ----------------------------------------------------------------- project ---
step "Project files: $PROJECT_DIR"
prepare_project_dir "$PROJECT_DIR"

if ! fetch_project_source "$PROJECT_DIR"; then
    if [[ ! -e "$PROJECT_DIR/index.php" && ! -e "$PROJECT_DIR/index.html" ]]; then
        # Values are passed through PHP's var_export, so they are always valid PHP literals
        php_str() { php -r 'echo var_export($argv[1], true);' -- "$1"; }
        {
            echo '<?php'
            echo '// Placeholder created by devops-quick-server — replace with your application.'
            echo "\$project = $(php_str "$PROJECT_NAME");"
            if ! is_yes "$SKIP_DB"; then
                echo "\$db = ['name' => $(php_str "$DB_NAME"), 'user' => $(php_str "$DB_USER"), 'pass' => $(php_str "$DB_PASS")];"
            fi
            cat <<'PHP'
$dbStatus = 'not configured';
if (isset($db)) {
    try {
        new PDO("mysql:host=localhost;dbname={$db['name']}", $db['user'], $db['pass']);
        $dbStatus = '<b style="color:green">connected</b>';
    } catch (PDOException $e) {
        $dbStatus = '<b style="color:red">failed</b>';
    }
}
?>
<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title><?= htmlspecialchars($project) ?></title>
<style>body{font-family:system-ui,sans-serif;max-width:40rem;margin:4rem auto;padding:0 1rem;color:#222}code{background:#f3f3f3;padding:.1rem .3rem}</style>
</head>
<body>
  <h1><?= htmlspecialchars($project) ?> is live 🚀</h1>
  <p>PHP <?= PHP_VERSION ?> on <?= htmlspecialchars(php_uname('n')) ?></p>
  <p>Database: <?= $dbStatus ?></p>
  <p>Replace <code><?= __FILE__ ?></code> with your application.</p>
</body>
</html>
PHP
        } >"$PROJECT_DIR/index.php"
        ok "Placeholder index.php created"
    else
        ok "Existing files kept"
    fi
fi

# PHP dependencies — a fresh clone has no vendor/ folder
if [[ -f "$PROJECT_DIR/composer.json" && ! -d "$PROJECT_DIR/vendor" ]]; then
    if command -v composer >/dev/null 2>&1; then
        step "Composer dependencies"
        (cd "$PROJECT_DIR" && run_as_app_user composer install --no-dev --optimize-autoloader --no-interaction --no-progress)
        ok "vendor/ installed"
    else
        warn "composer.json found but Composer is not installed (INSTALL_COMPOSER=no) — run composer install manually."
    fi
fi

IS_LARAVEL=no
[[ -f "$PROJECT_DIR/artisan" ]] && IS_LARAVEL=yes

# Laravel: create .env once (never overwrites an existing one)
if [[ "$IS_LARAVEL" == "yes" && ! -f "$PROJECT_DIR/.env" && -f "$PROJECT_DIR/.env.example" ]]; then
    step "Laravel .env"
    cp "$PROJECT_DIR/.env.example" "$PROJECT_DIR/.env"
    env_set() {   # env_set KEY VALUE — replaces "KEY=..." or "# KEY=..." , appends if missing
        local f="$PROJECT_DIR/.env"
        if grep -Eq "^#? ?$1=" "$f"; then sed -i -E "s|^#? ?$1=.*|$1=$2|" "$f"; else echo "$1=$2" >>"$f"; fi
    }
    env_set APP_ENV production
    env_set APP_DEBUG false
    env_set APP_URL "http://$(is_real_domain "${DOMAIN%% *}" && echo "${DOMAIN%% *}" || server_ip)"
    if ! is_yes "$SKIP_DB"; then
        env_set DB_CONNECTION mysql
        env_set DB_HOST 127.0.0.1
        env_set DB_PORT 3306
        env_set DB_DATABASE "$DB_NAME"
        env_set DB_USERNAME "$DB_USER"
        env_set DB_PASSWORD "$DB_PASS"
    fi
    chown "$APP_USER":www-data "$PROJECT_DIR/.env"
    if [[ -d "$PROJECT_DIR/vendor" ]]; then
        (cd "$PROJECT_DIR" && run_as_app_user php artisan key:generate --force --no-interaction >/dev/null)
        ok ".env created (production, DB credentials, APP_KEY)"
    else
        ok ".env created — run 'php artisan key:generate' after composer install"
    fi
    info "Run migrations when ready:  cd $PROJECT_DIR && php artisan migrate --force"
fi

# Auto-detect web root: Laravel / Symfony serve /public
if [[ -z "$WEB_ROOT" && "$IS_LARAVEL" == "yes" ]]; then
    WEB_ROOT=public
    info "Laravel detected → serving $PROJECT_DIR/public"
fi
DOC_ROOT="$PROJECT_DIR${WEB_ROOT:+/$WEB_ROOT}"

step "Permissions"
chown -R "$APP_USER":www-data "$PROJECT_DIR"
# u=rwX,go=rX → dirs 755, files 644, but keeps existing executables (vendor/bin, artisan) executable
chmod -R u=rwX,go=rX "$PROJECT_DIR"
# Folders PHP must write to (group www-data)
for writable in storage bootstrap/cache wp-content/uploads wp-content/cache; do
    if [[ -d "$PROJECT_DIR/$writable" ]]; then
        chmod -R g+w "$PROJECT_DIR/$writable"
        info "Writable by PHP: $writable"
    fi
done
# Secrets: readable by the owner and PHP (www-data group) only — never world-readable
for secret in .env wp-config.php; do
    if [[ -f "$PROJECT_DIR/$secret" ]]; then chmod 640 "$PROJECT_DIR/$secret"; fi
done
ok "Owner $APP_USER:www-data, dirs 755, files 644, secrets 640"

if [[ -n "$SQL_FILE_PATH" ]] && ! is_yes "$SKIP_DB"; then
    step "Database import"
    mysql_import "$DB_NAME" "$SQL_FILE_PATH"
fi

# ------------------------------------------------------------------- nginx ---
step "Nginx site"
cat >"/etc/nginx/sites-available/$PROJECT_NAME" <<EOF
# Managed by devops-quick-server (lemp-setup.sh)
server {
    listen 80;
    listen [::]:80;
    server_name ${DOMAIN};

    root ${DOC_ROOT};
    index index.php index.html index.htm;

    client_max_body_size 64M;

    location / {
        try_files \$uri \$uri/ /index.php?\$query_string;
    }

    location ~ \.php\$ {
        include snippets/fastcgi-php.conf;
        fastcgi_pass unix:${PHP_FPM_SOCK};
    }

    location ~* \.(jpg|jpeg|png|gif|webp|svg|ico|css|js|woff2?)\$ {
        expires 30d;
        access_log off;
    }

    # Deny hidden files (.env, .git, .htaccess) but allow /.well-known (SSL validation)
    location ~ /\.(?!well-known) {
        deny all;
    }

    access_log /var/log/nginx/${PROJECT_NAME}.access.log;
    error_log  /var/log/nginx/${PROJECT_NAME}.error.log;
}
EOF
nginx_enable_site "$PROJECT_NAME"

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

# ----------------------------------------------------------------- summary ---
step "Health check"
services=(nginx "php${PHP_VERSION}-fpm")
is_yes "$SKIP_DB" || services+=(mysql)
for svc in "${services[@]}"; do
    if svc_is_active "$svc"; then ok "$svc running"; else warn "$svc is NOT running"; fi
done

if ! is_yes "$SKIP_DB"; then
    save_vars "$PROJECT_NAME" PROJECT_DIR DB_NAME DB_USER DB_PASS PHP_VERSION
fi

HOST=$(is_real_domain "${DOMAIN%% *}" && echo "${DOMAIN%% *}" || server_ip)
summary \
    "URL"          "$SCHEME://$HOST" \
    "Project"      "$PROJECT_DIR" \
    "Web root"     "$DOC_ROOT" \
    "PHP"          "$PHP_VERSION ($PHP_FPM_SOCK)" \
    "Database"     "$(is_yes "$SKIP_DB" && echo skipped || echo "$DB_NAME")" \
    "DB user"      "$(is_yes "$SKIP_DB" && echo - || echo "$DB_USER")" \
    "DB password"  "$(is_yes "$SKIP_DB" && echo - || echo "$DB_PASS")" \
    "Nginx config" "/etc/nginx/sites-available/$PROJECT_NAME" \
    "Logs"         "/var/log/nginx/${PROJECT_NAME}.error.log"

if [[ "$SCHEME" == "http" ]] && is_real_domain "${DOMAIN%% *}"; then
    info "Add HTTPS later:  sudo DOMAIN='${DOMAIN}' $SCRIPT_DIR/ssl-setup.sh"
fi
