# RabbitMQ for Laravel Queues (Ubuntu, production)

> Automated: `sudo RABBITMQ_PASS='S3cret!' ./scripts/rabbitmq-setup.sh`
> The steps below are what the script does, for manual setups and debugging.

## 1. Install

```bash
sudo apt update
sudo apt install -y rabbitmq-server
sudo systemctl enable --now rabbitmq-server
sudo systemctl status rabbitmq-server
```

## 2. Management UI (optional)

```bash
sudo rabbitmq-plugins enable rabbitmq_management
# → http://SERVER_IP:15672
```

## 3. Create an application user (and remove the default `guest`)

```bash
sudo rabbitmqctl add_user app_user 'strong_password'
sudo rabbitmqctl set_user_tags app_user administrator     # only needed to log in to the UI
sudo rabbitmqctl set_permissions -p / app_user ".*" ".*" ".*"
sudo rabbitmqctl delete_user guest
```

## 4. Firewall

Laravel on the **same** server talks to `127.0.0.1:5672` → **do not open 5672 publicly**.

```bash
# Only if another server must connect — restrict to its IP:
sudo ufw allow from 10.0.0.5 to any port 5672 proto tcp

# Management UI: prefer an SSH tunnel instead of opening 15672
ssh -L 15672:127.0.0.1:15672 user@SERVER_IP    # then open http://localhost:15672
```

## 5. Laravel

```bash
composer require vladimir-yuldashev/laravel-queue-rabbitmq
```

```dotenv
QUEUE_CONNECTION=rabbitmq
RABBITMQ_HOST=127.0.0.1
RABBITMQ_PORT=5672
RABBITMQ_USER=app_user
RABBITMQ_PASSWORD=strong_password
RABBITMQ_VHOST=/
```

```bash
php artisan optimize:clear
php artisan config:cache
```

## 6. Supervisor — keeps the worker running (required in production)

```bash
sudo apt install -y supervisor
sudo nano /etc/supervisor/conf.d/laravel-rabbitmq.conf
```

```ini
[program:laravel-rabbitmq]
process_name=%(program_name)s_%(process_num)02d
command=php /var/www/project/artisan queue:work rabbitmq --sleep=3 --tries=3 --max-time=3600
autostart=true
autorestart=true
stopasgroup=true
killasgroup=true
numprocs=1
user=www-data
redirect_stderr=true
stdout_logfile=/var/www/project/storage/logs/worker.log
stopwaitsecs=3600
```

```bash
sudo supervisorctl reread
sudo supervisorctl update
sudo supervisorctl start "laravel-rabbitmq:*"
sudo supervisorctl status
```

After every deploy: `php artisan queue:restart` (workers finish the current job, then reload code).

## Troubleshooting

| Check | Command |
|-------|---------|
| Broker running? | `sudo rabbitmqctl status` |
| Queues + message counts | `sudo rabbitmqctl list_queues name messages consumers` |
| Worker logs | `tail -f /var/www/project/storage/logs/worker.log` |
| Failed jobs | `php artisan queue:failed` / `php artisan queue:retry all` |
| `ACCESS_REFUSED` | Wrong user/password or missing `set_permissions` on the vhost |
