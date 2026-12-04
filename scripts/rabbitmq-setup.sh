#!/usr/bin/env bash
# =============================================================================
#  RabbitMQ setup — broker + app user + optional Laravel Supervisor worker
#
#  Usage:
#    sudo ./rabbitmq-setup.sh
#    sudo RABBITMQ_USER=app RABBITMQ_PASS='S3cretPass' LARAVEL_PATH=/var/www/shop ./rabbitmq-setup.sh
#
#  Manual walkthrough: docs/laravel/rabbitmq.md
# =============================================================================
SCRIPT_DIR="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)"
# shellcheck source=lib/common.sh
source "$SCRIPT_DIR/lib/common.sh"

usage() {
    cat <<'EOF'
RabbitMQ setup

Usage: sudo ./rabbitmq-setup.sh [--config FILE] [--yes]

Settings:
  RABBITMQ_USER     Application user                      [app_user]
  RABBITMQ_PASS     Password (generated if empty)
  RABBITMQ_VHOST    Virtual host                          [/]
  ENABLE_UI         yes = management UI on :15672         [yes]
  LARAVEL_PATH      Laravel project → creates a Supervisor queue worker
  WORKER_PROCESSES  Number of worker processes            [1]
  WORKER_USER       Linux user for the worker             [www-data]
EOF
}

parse_args "$@"
require_root
require_ubuntu

: "${RABBITMQ_USER:=app_user}"
: "${RABBITMQ_PASS:=}"
: "${RABBITMQ_VHOST:=/}"
: "${ENABLE_UI:=yes}"
: "${LARAVEL_PATH:=}"
: "${WORKER_PROCESSES:=1}"
: "${WORKER_USER:=www-data}"

require_slug RABBITMQ_USER "$RABBITMQ_USER"
load_saved_var rabbitmq RABBITMQ_PASS
[[ -n "$RABBITMQ_PASS" ]] || RABBITMQ_PASS=$(random_password)
require_safe_password RABBITMQ_PASS "$RABBITMQ_PASS"
[[ -z "$LARAVEL_PATH" || -f "$LARAVEL_PATH/artisan" ]] || die "LARAVEL_PATH has no artisan file: $LARAVEL_PATH"

step "Install RabbitMQ"
command -v rabbitmqctl >/dev/null 2>&1 || apt_install rabbitmq-server
svc_enable_start rabbitmq-server
rabbitmqctl await_startup >/dev/null 2>&1 || sleep 5
ok "RabbitMQ $(rabbitmqctl version 2>/dev/null || echo running)"

if is_yes "$ENABLE_UI"; then
    rabbitmq-plugins enable --quiet rabbitmq_management >/dev/null
    ok "Management UI enabled on port 15672"
fi

step "Users & permissions"
if rabbitmqctl list_vhosts --silent | grep -x -- "$RABBITMQ_VHOST" >/dev/null; then :; else
    rabbitmqctl add_vhost "$RABBITMQ_VHOST" >/dev/null
fi
if rabbitmqctl list_users --silent | awk '{print $1}' | grep -x -- "$RABBITMQ_USER" >/dev/null; then
    rabbitmqctl change_password "$RABBITMQ_USER" "$RABBITMQ_PASS" >/dev/null
    info "User '$RABBITMQ_USER' exists — password updated"
else
    rabbitmqctl add_user "$RABBITMQ_USER" "$RABBITMQ_PASS" >/dev/null
fi
rabbitmqctl set_user_tags "$RABBITMQ_USER" administrator >/dev/null
rabbitmqctl set_permissions -p "$RABBITMQ_VHOST" "$RABBITMQ_USER" ".*" ".*" ".*" >/dev/null
if rabbitmqctl list_users --silent | awk '{print $1}' | grep -x guest >/dev/null; then
    rabbitmqctl delete_user guest >/dev/null
    info "Removed default 'guest' user"
fi
ok "User '$RABBITMQ_USER' has full access to vhost '$RABBITMQ_VHOST'"

if [[ -n "$LARAVEL_PATH" ]]; then
    step "Supervisor worker for $LARAVEL_PATH"
    command -v supervisorctl >/dev/null 2>&1 || apt_install supervisor
    svc_enable_start supervisor
    name="laravel-rabbitmq-$(basename "$LARAVEL_PATH")"
    cat >"/etc/supervisor/conf.d/${name}.conf" <<EOF
; Managed by devops-quick-server
[program:${name}]
process_name=%(program_name)s_%(process_num)02d
command=php ${LARAVEL_PATH}/artisan queue:work rabbitmq --sleep=3 --tries=3 --max-time=3600
directory=${LARAVEL_PATH}
autostart=true
autorestart=true
stopasgroup=true
killasgroup=true
numprocs=${WORKER_PROCESSES}
user=${WORKER_USER}
redirect_stderr=true
stdout_logfile=${LARAVEL_PATH}/storage/logs/worker.log
stopwaitsecs=3600
EOF
    supervisorctl reread >/dev/null
    supervisorctl update >/dev/null
    ok "Supervisor program '$name' ($WORKER_PROCESSES process(es))"
    if ! grep -q "vladimir-yuldashev/laravel-queue-rabbitmq" "$LARAVEL_PATH/composer.json" 2>/dev/null; then
        warn "Laravel package missing. Run in $LARAVEL_PATH: composer require vladimir-yuldashev/laravel-queue-rabbitmq"
    fi
fi

save_vars rabbitmq RABBITMQ_USER RABBITMQ_PASS RABBITMQ_VHOST

summary \
    "AMQP"        "127.0.0.1:5672 (keep closed to the internet)" \
    "UI"          "$(is_yes "$ENABLE_UI" && echo "ssh -L 15672:127.0.0.1:15672 user@$(server_ip) → http://localhost:15672" || echo disabled)" \
    "User"        "$RABBITMQ_USER" \
    "Password"    "$RABBITMQ_PASS" \
    "VHost"       "$RABBITMQ_VHOST"

cat <<EOF
  Laravel .env:
    QUEUE_CONNECTION=rabbitmq
    RABBITMQ_HOST=127.0.0.1
    RABBITMQ_PORT=5672
    RABBITMQ_USER=${RABBITMQ_USER}
    RABBITMQ_PASSWORD=${RABBITMQ_PASS}
    RABBITMQ_VHOST=${RABBITMQ_VHOST}

EOF
