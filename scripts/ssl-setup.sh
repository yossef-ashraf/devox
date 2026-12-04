#!/usr/bin/env bash
# =============================================================================
#  SSL setup — Let's Encrypt certificate for an existing Nginx site
#
#  Usage:
#    sudo DOMAIN=example.com SSL_EMAIL=you@example.com ./ssl-setup.sh
#    sudo DOMAIN="example.com www.example.com" ./ssl-setup.sh
#
#  Prerequisites: DNS A record → this server, port 80 open, and an enabled
#  Nginx site whose server_name contains the domain (lemp/node scripts do that).
# =============================================================================
SCRIPT_DIR="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)"
# shellcheck source=lib/common.sh
source "$SCRIPT_DIR/lib/common.sh"

usage() {
    cat <<'EOF'
SSL setup — Let's Encrypt for an existing Nginx site

Usage: sudo DOMAIN="example.com www.example.com" SSL_EMAIL=you@example.com ./ssl-setup.sh

Settings:
  DOMAIN      One or more domains, space separated (required)
  SSL_EMAIL   Email for expiry notices (recommended)
EOF
}

parse_args "$@"
require_root
require_ubuntu

: "${DOMAIN:=}"
: "${SSL_EMAIL:=}"
[[ -n "$DOMAIN" ]] || { usage; die "DOMAIN is required."; }
read -r -a domains <<<"$DOMAIN"

step "Pre-flight checks"
command -v nginx >/dev/null 2>&1 || die "Nginx is not installed."
ip=$(server_ip)
for d in "${domains[@]}"; do
    is_real_domain "$d" || die "'$d' is not a valid public domain."
    resolved=$(getent ahostsv4 "$d" | awk 'NR==1{print $1}' || true)
    if [[ -z "$resolved" ]]; then
        die "$d does not resolve in DNS yet. Create an A record → $ip and retry."
    fi
    info "$d → $resolved"
    grep -rqsw -- "$d" /etc/nginx/sites-enabled/ \
        || warn "No enabled Nginx site has 'server_name $d' — certbot may not know where to install it."
done
ok "DNS resolves"

step "Certificate"
obtain_letsencrypt "$SSL_EMAIL" "${domains[@]}"

step "Auto-renewal"
if has_systemd && systemctl list-timers 2>/dev/null | grep certbot >/dev/null; then
    ok "certbot.timer is active (renews automatically)"
else
    warn "certbot timer not found — add a cron job: 0 3 * * * certbot renew --quiet"
fi
certbot renew --dry-run >/dev/null 2>&1 && ok "Renewal dry-run passed" || warn "Renewal dry-run failed — run: certbot renew --dry-run"

summary \
    "Domains"     "${domains[*]}" \
    "URL"         "https://${domains[0]}" \
    "Certificate" "/etc/letsencrypt/live/${domains[0]}/fullchain.pem" \
    "Check"       "sudo certbot certificates"
