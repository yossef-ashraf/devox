#!/usr/bin/env bash
# =============================================================================
#  Server bootstrap — run ONCE on a fresh Ubuntu VPS, before any stack script
#
#  - system upgrade + essential tools
#  - timezone
#  - swap file (prevents npm / composer builds from being OOM-killed)
#  - UFW firewall (SSH port detected automatically — you won't be locked out)
#  - fail2ban (SSH brute-force protection)
#  - unattended security upgrades
#  - optional deploy user with your SSH key
#
#  Usage:
#    sudo ./server-bootstrap.sh
#    sudo TIMEZONE=Africa/Cairo SWAP_SIZE=4G DEPLOY_USER=deploy ./server-bootstrap.sh
# =============================================================================
SCRIPT_DIR="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)"
# shellcheck source=lib/common.sh
source "$SCRIPT_DIR/lib/common.sh"

usage() {
    cat <<'EOF'
Server bootstrap — fresh Ubuntu VPS baseline

Usage: sudo ./server-bootstrap.sh [--config FILE] [--yes]

Settings:
  TIMEZONE            e.g. Africa/Cairo, Europe/Berlin       [UTC]
  SWAP_SIZE           Swap file size, "0" to skip            [2G]
  ENABLE_FIREWALL     yes/no                                 [yes]
  ENABLE_FAIL2BAN     yes/no                                 [yes]
  AUTO_UPDATES        yes = unattended security upgrades     [yes]
  DEPLOY_USER         Create this sudo user (copies root's authorized_keys)
EOF
}

parse_args "$@"
require_root
require_ubuntu

: "${TIMEZONE:=UTC}"
: "${SWAP_SIZE:=2G}"
: "${ENABLE_FIREWALL:=yes}"
: "${ENABLE_FAIL2BAN:=yes}"
: "${AUTO_UPDATES:=yes}"
: "${DEPLOY_USER:=}"

[[ -e "/usr/share/zoneinfo/$TIMEZONE" ]] || die "Unknown TIMEZONE: $TIMEZONE (see: timedatectl list-timezones)"
[[ -z "$DEPLOY_USER" ]] || require_slug DEPLOY_USER "$DEPLOY_USER"

step "System upgrade"
apt_upgrade
apt_install ca-certificates curl wget git unzip zip htop ncdu jq rsync nano vim \
    software-properties-common gnupg lsb-release net-tools
ok "Packages up to date + essential tools installed"

step "Timezone: $TIMEZONE"
if command -v timedatectl >/dev/null 2>&1 && has_systemd; then
    timedatectl set-timezone "$TIMEZONE"
else
    ln -sf "/usr/share/zoneinfo/$TIMEZONE" /etc/localtime && echo "$TIMEZONE" >/etc/timezone
fi
ok "$(date)"

if [[ "$SWAP_SIZE" != "0" ]]; then
    step "Swap ($SWAP_SIZE)"
    if [[ -n "$(swapon --show=NAME --noheadings)" ]]; then
        ok "Swap already active: $(swapon --show=NAME,SIZE --noheadings | xargs)"
    else
        fallocate -l "$SWAP_SIZE" /swapfile 2>/dev/null || dd if=/dev/zero of=/swapfile bs=1M count=$(( ${SWAP_SIZE%G} * 1024 )) status=none
        chmod 600 /swapfile
        mkswap /swapfile >/dev/null
        swapon /swapfile
        grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >>/etc/fstab
        sysctl -q vm.swappiness=10
        echo 'vm.swappiness=10' >/etc/sysctl.d/99-swappiness.conf
        ok "Swap enabled: $SWAP_SIZE (swappiness 10)"
    fi
fi

if is_yes "$ENABLE_FIREWALL"; then
    step "Firewall (UFW)"
    apt_install ufw
    port=$(ssh_port)
    ufw allow "${port}/tcp" comment 'SSH' >/dev/null      # ALWAYS before enabling
    ufw allow 80/tcp comment 'HTTP' >/dev/null
    ufw allow 443/tcp comment 'HTTPS' >/dev/null
    ufw default deny incoming >/dev/null
    ufw default allow outgoing >/dev/null
    ufw --force enable >/dev/null
    ok "UFW active — open: ${port} (SSH), 80, 443"
    info "Remember your cloud provider's firewall / security group too."
fi

if is_yes "$ENABLE_FAIL2BAN"; then
    step "fail2ban"
    apt_install fail2ban
    cat >/etc/fail2ban/jail.d/sshd.local <<EOF
[sshd]
enabled  = true
port     = $(ssh_port)
maxretry = 5
findtime = 10m
bantime  = 1h
EOF
    svc_enable_start fail2ban
    svc_restart fail2ban
    ok "SSH brute-force protection on (5 tries / 10 min → 1h ban)"
fi

if is_yes "$AUTO_UPDATES"; then
    step "Automatic security updates"
    apt_install unattended-upgrades
    cat >/etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
EOF
    ok "unattended-upgrades enabled (security patches daily)"
fi

if [[ -n "$DEPLOY_USER" ]]; then
    step "Deploy user: $DEPLOY_USER"
    if ! id "$DEPLOY_USER" >/dev/null 2>&1; then
        adduser --disabled-password --gecos "" "$DEPLOY_USER" >/dev/null
    fi
    usermod -aG sudo,www-data "$DEPLOY_USER"
    home=$(getent passwd "$DEPLOY_USER" | cut -d: -f6)
    if [[ -f /root/.ssh/authorized_keys ]]; then
        install -d -m 700 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$home/.ssh"
        install -m 600 -o "$DEPLOY_USER" -g "$DEPLOY_USER" /root/.ssh/authorized_keys "$home/.ssh/authorized_keys"
        ok "Copied root's SSH keys → ssh $DEPLOY_USER@$(server_ip)"
    else
        warn "/root/.ssh/authorized_keys not found — add a key for $DEPLOY_USER manually."
    fi
    info "Set a sudo password:  passwd $DEPLOY_USER"
fi

summary \
    "Server IP"   "$(server_ip)" \
    "Timezone"    "$TIMEZONE" \
    "Swap"        "$(swapon --show=SIZE --noheadings | xargs || echo none)" \
    "Firewall"    "$(is_yes "$ENABLE_FIREWALL" && echo "UFW: SSH $(ssh_port), 80, 443" || echo skipped)" \
    "fail2ban"    "$(is_yes "$ENABLE_FAIL2BAN" && echo on || echo skipped)" \
    "Next step"   "sudo ./lemp-setup.sh  |  sudo ./node-setup.sh  |  sudo ./n8n-setup.sh"

[[ -f /var/run/reboot-required ]] && warn "A reboot is required to finish kernel updates: sudo reboot"
exit 0
