# 🚀 DevOps Quick Server

**From a blank Ubuntu VPS to a running, secured app in minutes.** Idempotent setup scripts,
ready-to-run Docker stacks, GitHub Actions deploy pipelines, and the server notes you keep searching for.

**📖 Read it explained (English / عربي): [yossef-ashraf.github.io/devox](https://yossef-ashraf.github.io/devox/)**: guides for every script, a system map, search and the history.

```bash
git clone https://github.com/yossef-ashraf/devox.git devops-quick-server
cd devops-quick-server/scripts
sudo ./server-bootstrap.sh                                   # firewall, swap, fail2ban, updates
sudo PROJECT_NAME=shop DOMAIN=shop.example.com ENABLE_SSL=yes ./lemp-setup.sh
```

---

## What's inside

```
devops-quick-server/
├── scripts/            Server setup: run on Ubuntu 22.04 / 24.04
│   ├── server-bootstrap.sh     Fresh-VPS baseline (UFW, swap, fail2ban, auto-updates)
│   ├── lemp-setup.sh           Nginx + MySQL + PHP + Composer  (PHP / WordPress / Laravel)
│   ├── node-setup.sh           Node + PM2 + Nginx  (+ MySQL or MongoDB)
│   ├── n8n-setup.sh            n8n service + HTTPS  (SQLite or PostgreSQL)
│   ├── rabbitmq-setup.sh       RabbitMQ + Laravel queue worker
│   ├── ssl-setup.sh            Let's Encrypt for an existing site
│   ├── lib/common.sh           Shared helpers (logging, apt, nginx, mysql, ssl)
│   └── examples/*.env          Config file templates
│
├── docker/             Runnable stacks: docker compose up
│   ├── node-mongo/  node-mysql/  php-apache-mysql/  php-nginx-mysql/
│   └── laravel/                PHP-FPM, Nginx, MySQL, Redis, queue, scheduler, Xdebug
│
├── pipelines/          GitHub Actions → SSH deploy templates
│   ├── basic/                  git pull (WordPress, static)
│   ├── node/                   test → build → pm2 reload
│   └── laravel/                test → composer → migrate → optimize
│
├── docs/               Guides & cheat-sheets
    ├── quick-reference.md      Daily commands in one page
    ├── server/                 nginx · ssl · installation
    ├── git/                    commands · ssh-deploy-keys · release-tags
    ├── laravel/                reverb-websocket · rabbitmq
│   └── tools/                  mysql · n8n · strapi · apache-benchmark · file-monitoring
│
├── .AGENTS/            The Brain: bilingual guides, tree code, dependencies, timeline
└── brain/              The Brain viewer, published to GitHub Pages
```

## Pick your path

| I want to… | Go to |
|------------|-------|
| Set up a new server | [`scripts/`](scripts/README.md): start with `server-bootstrap.sh` |
| Host a PHP / WordPress / Laravel site | [`scripts/lemp-setup.sh`](scripts/lemp-setup.sh) |
| Host a Node.js app | [`scripts/node-setup.sh`](scripts/node-setup.sh) |
| Self-host n8n | [`scripts/n8n-setup.sh`](scripts/n8n-setup.sh) |
| Add HTTPS | [`scripts/ssl-setup.sh`](scripts/ssl-setup.sh) · [docs/server/ssl.md](docs/server/ssl.md) |
| Develop locally with Docker | [`docker/`](docker/README.md) |
| Auto-deploy on `git push` | [`pipelines/`](pipelines/README.md) |
| Fix "Permission denied (publickey)" on the server | [docs/git/ssh-deploy-keys.md](docs/git/ssh-deploy-keys.md) |
| Get Laravel Reverb WebSockets working behind Nginx | [docs/laravel/reverb-websocket.md](docs/laravel/reverb-websocket.md) |
| Look up a command | [docs/quick-reference.md](docs/quick-reference.md) |
| Understand how it all fits together | [The Brain](https://yossef-ashraf.github.io/devox/) · [map](https://yossef-ashraf.github.io/devox/#/map) |

## Design principles

- **Safe to re-run.** Every script checks before it acts, so you can fix a problem and run it again.
- **Fail loudly.** A broken step stops the script and names the line, instead of printing ✅ and carrying on.
- **Secure by default.** Generated passwords, no root-password MySQL, non-root app processes, databases not exposed, firewall that never locks out SSH.
- **No secrets in git.** Config lives in `.env` files (templates are `*.example`).
- **Current versions.** Ubuntu 24.04, PHP 8.3, Node 22, MySQL 8.4, MongoDB 8, Redis 7.

## Requirements

| Part | Needs |
|------|-------|
| `scripts/` | Ubuntu 22.04 or 24.04, `sudo`, internet access |
| `docker/` | Docker Engine 24+ with Compose v2 (`docker compose`) |
| `pipelines/` | GitHub repository + SSH access to your server |

## Contributing

- Shell scripts: `bash -n` + [ShellCheck](https://www.shellcheck.net/) clean (CI runs both: [`.github/workflows/lint.yml`](.github/workflows/lint.yml)).
- Keep scripts idempotent and Ubuntu-only. Put shared logic in `scripts/lib/common.sh`.
- Line endings are enforced as LF by `.gitattributes`. CRLF breaks bash.
- AI agents: read [`AGENTS.md`](AGENTS.md) first, and keep `.AGENTS/` in step with your change.
