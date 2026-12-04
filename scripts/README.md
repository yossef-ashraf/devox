# Server Scripts

Idempotent setup scripts for **Ubuntu 22.04 / 24.04**. Each one:

- **fails fast** with the exact line that broke (instead of printing ✅ and carrying on);
- is **safe to re-run** after a fix, because existing packages, users and databases are reused;
- **generates strong passwords** when you don't set one, and keeps them in `/root/.devops-quick-server/<project>.env` (root-only);
- is configured with **environment variables** or a `--config file.env` (see [`examples/`](examples)).

## Get the scripts onto the server

```bash
git clone https://github.com/yossef-ashraf/devox.git devops-quick-server
cd devops-quick-server/scripts
```

All scripts need `lib/common.sh`, so run them from the cloned folder.

## The scripts

| Script | What you get |
|--------|--------------|
| [`server-bootstrap.sh`](server-bootstrap.sh) | **Run first on a new VPS.** Upgrades, timezone, swap, UFW firewall (auto-detects SSH port), fail2ban, automatic security updates, optional deploy user |
| [`lemp-setup.sh`](lemp-setup.sh) | Nginx + MySQL + PHP-FPM + Composer. Deploys from git / ZIP / placeholder, imports SQL, detects Laravel (`public/`), sets permissions, optional SSL |
| [`node-setup.sh`](node-setup.sh) | Node.js + PM2 (boot-persistent, non-root) + Nginx proxy + MySQL **or** MongoDB 8. Writes `.env` with `DATABASE_URL` |
| [`n8n-setup.sh`](n8n-setup.sh) | n8n as a hardened systemd service (own user), SQLite or PostgreSQL, HTTPS via Let's Encrypt or self-signed |
| [`rabbitmq-setup.sh`](rabbitmq-setup.sh) | RabbitMQ + app user (removes `guest`), optional Laravel queue worker under Supervisor |
| [`ssl-setup.sh`](ssl-setup.sh) | Let's Encrypt for an existing Nginx site, with DNS pre-checks + renewal test |

Every script has `--help`.

## Examples

```bash
# Fresh VPS
sudo TIMEZONE=Africa/Cairo DEPLOY_USER=deploy ./server-bootstrap.sh

# WordPress / PHP site from a ZIP + SQL dump, with HTTPS
sudo PROJECT_NAME=blog DOMAIN="blog.example.com www.blog.example.com" \
     ZIP_FILE_PATH=/root/blog.zip SQL_FILE_PATH=/root/blog.sql \
     ENABLE_SSL=yes SSL_EMAIL=me@example.com ./lemp-setup.sh

# Laravel from git (web root "public" is detected automatically)
sudo PROJECT_NAME=shop GIT_REPO_URL=git@github.com:org/shop.git GIT_BRANCH=main ./lemp-setup.sh

# Node API with MongoDB
sudo PROJECT_NAME=api APP_PORT=4000 DB_TYPE=mongodb DOMAIN=api.example.com ./node-setup.sh

# n8n with PostgreSQL
sudo DOMAIN=n8n.example.com SSL_EMAIL=me@example.com DB_TYPE=postgres ./n8n-setup.sh

# Everything from a file, no prompts (CI / automation)
sudo ./lemp-setup.sh --config examples/lemp.env --yes
```

> Run with `sudo` **from your normal user**. Project files and PM2 processes will belong to that user,
> not root. Override with `APP_USER=deploy`.

## Coming from the old scripts?

| Old | New |
|-----|-----|
| `server-init.sh`, `server-full-init.sh` | `lemp-setup.sh` |
| `server-start.sh`, `server-start-backup.sh` (ZIP + SQL) | `lemp-setup.sh` with `ZIP_FILE_PATH` + `SQL_FILE_PATH` |
| `node-init.sh` | `node-setup.sh` |
| `n8n-setup.sh` (MySQL/Mongo) | `n8n-setup.sh` (SQLite/PostgreSQL — the only DBs n8n still supports) |
| `RabbitMQ.sh` (notes) | `rabbitmq-setup.sh` + [docs/laravel/rabbitmq.md](../docs/laravel/rabbitmq.md) |

Bugs fixed along the way:

- Functions were called **before they were defined** (`create_default_node_app`, `create_self_signed_ssl`), so those steps always failed.
- MySQL root's password was set to `DB_PASS`, but the next commands logged in with `root`/`root`. The database and user were never created.
- The MySQL root password was hard-coded to `root` and printed on screen. Root now uses Ubuntu's socket auth (no password).
- `check_success` read `$?` after other commands had run, and steps continued after failures.
- `ln -s` failed on re-runs, and `cp $TMP/.*` copied `..`.
- n8n: `certbot --nginx` ran before any Nginx site existed, the unit file was written without root, n8n ran as root, and there was no encryption key, so saved credentials were lost on reinstall.
- MongoDB: the `mongo` shell is gone (now `mongosh`) and the repo was hard-coded to `jammy`.

## Where things end up

| What | Where |
|------|-------|
| Project files | `/var/www/<PROJECT_NAME>` |
| Nginx site | `/etc/nginx/sites-available/<PROJECT_NAME>` |
| Generated credentials | `/root/.devops-quick-server/<PROJECT_NAME>.env` |
| Node app config | `/var/www/<PROJECT_NAME>/.env` |
| n8n config / data | `/etc/n8n/n8n.env` · `/var/lib/n8n/.n8n` |
