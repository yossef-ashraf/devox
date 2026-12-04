# Docker Stacks

Self-contained, runnable examples. Each folder works on its own:

```bash
cd docker/<stack>
cp .env.example .env          # set passwords
docker compose up -d --build
docker compose --profile tools up -d   # optional: phpMyAdmin / mongo-express / Mailpit
```

| Stack | Services | URL | Use it for |
|-------|----------|-----|-----------|
| [`node-mongo`](node-mongo) | Node 22 · MongoDB 8 · mongo-express | `:3000/employees` | REST API with MongoDB |
| [`node-mysql`](node-mysql) | Node 22 · MySQL 8.4 · phpMyAdmin | `:3000/employees` | REST API with MySQL |
| [`php-apache-mysql`](php-apache-mysql) | PHP 8.3 + Apache · MySQL 8.4 | `:8000` | Classic PHP / legacy apps with `.htaccess` |
| [`php-nginx-mysql`](php-nginx-mysql) | Nginx · PHP-FPM 8.3 · MySQL 8.4 | `:8000` | Modern PHP, one process per container |
| [`laravel`](laravel) | PHP-FPM 8.3 · Nginx · MySQL 8.4 · Redis 7 · queue · scheduler · Xdebug · Mailpit | `:8000` | Full Laravel dev environment |

## Conventions used in every stack

- **Secrets in `.env`**, never in `compose.yml` (`.env` is git-ignored; `.env.example` is the template).
- **Health checks** — the app waits for the database to be *ready*, not just *started*.
- **Databases are not published** to the host (except Laravel's, bound to `127.0.0.1` for GUI clients).
- **Admin tools are opt-in** (`--profile tools`) and bound to `127.0.0.1` only.
- **Non-root** app containers where the image allows it.
- `mysql` initial SQL lives in `db/*.sql` and runs **only on the first start** (fresh volume).

## The Laravel stack

Copy `Dockerfile`, `compose.yml`, `.dockerignore` and the `docker/` folder into a Laravel project, then:

```bash
# Laravel .env  (DB_USERNAME must not be "root"; DB_PASSWORD must not be empty)
DB_USERNAME=laravel
DB_PASSWORD=secret
DB_HOST=mysql
REDIS_HOST=redis
MAIL_HOST=mailpit
MAIL_PORT=1025

docker compose up -d --build
docker compose exec app composer install
docker compose exec app php artisan key:generate
docker compose exec app php artisan migrate
```

- **Xdebug**: set `XDEBUG_MODE=debug` in `.env`, `docker compose up -d`, IDE listens on 9003,
  path mapping `project root → /var/www/html`.
- **Production image**: `docker build --target prod -t my-app .` (code + `vendor` baked in, no Xdebug).
- File permission problems on Linux? Build with your IDs: `UID=$(id -u) GID=$(id -g) docker compose build`.

## Everyday commands

```bash
docker compose ps                       # status + health
docker compose logs -f app              # follow logs
docker compose exec app sh              # shell inside a container
docker compose down                     # stop (data kept in volumes)
docker compose down -v                  # stop AND delete database volumes ⚠
docker compose build --no-cache app     # rebuild from scratch
docker system df && docker system prune # disk usage / cleanup
```

## Troubleshooting

| Problem | Fix |
|---------|-----|
| `port is already allocated` | Change `APP_PORT` / `WEB_PORT` / `PMA_PORT` in `.env` |
| DB changes in `db/init.sql` not applied | Init scripts run once — `docker compose down -v` to recreate the volume |
| `Access denied for user` after changing `.env` | Same: the user was created with the old password on first start |
| Laravel `Permission denied` on `storage/` | Rebuild with your `UID`/`GID` (see above) |
| Container restarting in a loop | `docker compose logs <service>` shows the real error |
