# Nginx Guide

Ready-to-paste server blocks and the commands you need day to day.
Replace `example.com` and the PHP version (`8.3`) with your own values.

> Automated alternative: [`scripts/lemp-setup.sh`](../../scripts/lemp-setup.sh) writes a working
> PHP site config for you, and [`scripts/ssl-setup.sh`](../../scripts/ssl-setup.sh) adds HTTPS.

---

## 1. Site lifecycle

```bash
sudo nano /etc/nginx/sites-available/example.com                      # create / edit
sudo ln -sf /etc/nginx/sites-available/example.com /etc/nginx/sites-enabled/   # enable
sudo rm /etc/nginx/sites-enabled/example.com                            # disable
sudo nginx -t && sudo systemctl reload nginx                            # ALWAYS test before reload
```

| Task | Command |
|------|---------|
| Status | `sudo systemctl status nginx` |
| Reload (no downtime) | `sudo systemctl reload nginx` |
| Restart | `sudo systemctl restart nginx` |
| Error log | `sudo tail -f /var/log/nginx/error.log` |
| Access log | `sudo tail -f /var/log/nginx/access.log` |
| Show full loaded config | `sudo nginx -T` |

---

## 2. PHP site (WordPress / plain PHP) — HTTP

```nginx
# /etc/nginx/sites-available/example.com
server {
    listen 80;
    listen [::]:80;
    server_name example.com www.example.com;

    root /var/www/example.com;
    index index.php index.html;

    client_max_body_size 64M;

    location / {
        try_files $uri $uri/ /index.php?$args;
    }

    location ~ \.php$ {
        include snippets/fastcgi-php.conf;              # already sets SCRIPT_FILENAME
        fastcgi_pass unix:/run/php/php8.3-fpm.sock;
    }

    # Long cache for static assets
    location ~* \.(jpg|jpeg|png|gif|webp|svg|ico|css|js|woff2?)$ {
        expires 30d;
        add_header Cache-Control "public";
        access_log off;
    }

    # WordPress hardening
    location = /xmlrpc.php { deny all; access_log off; }

    # Block hidden files (.env, .git, .htaccess) but allow ACME / pki-validation
    location ~ /\.(?!well-known) { deny all; }

    access_log /var/log/nginx/example.com.access.log;
    error_log  /var/log/nginx/example.com.error.log;
}
```

**Laravel:** set `root /var/www/example.com/public;` and use
`try_files $uri $uri/ /index.php?$query_string;`.

**Other port:** change `listen 80` to e.g. `listen 8080` and open it: `sudo ufw allow 8080/tcp`.

---

## 3. Same site with HTTPS (HTTP/2 + redirect)

Get the certificate first (see [ssl.md](ssl.md)). `certbot --nginx` can also edit the file for you.

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name example.com www.example.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;
    listen [::]:443 ssl;
    http2 on;                      # nginx >= 1.25; on older versions use: listen 443 ssl http2;
    server_name example.com www.example.com;

    ssl_certificate     /etc/letsencrypt/live/example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/example.com/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_session_cache shared:SSL:10m;
    ssl_session_timeout 1d;

    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
    add_header X-Frame-Options SAMEORIGIN always;
    add_header X-Content-Type-Options nosniff always;
    add_header Referrer-Policy strict-origin-when-cross-origin always;

    root /var/www/example.com;
    index index.php index.html;

    # ... same location blocks as the HTTP example above ...
}
```

> `X-Frame-Options DENY` breaks the WordPress customizer and some page builders — `SAMEORIGIN` is the safe default.

---

## 4. Reverse proxy (Node.js, n8n, Strapi, any app on a local port)

```nginx
map $http_upgrade $connection_upgrade {      # put once per http{} context
    default upgrade;
    ''      close;
}

server {
    listen 80;
    server_name app.example.com;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade           $http_upgrade;       # WebSockets
        proxy_set_header Connection        $connection_upgrade;
        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 300s;
    }
}
```

---

## 5. Global performance settings

```nginx
# /etc/nginx/nginx.conf  → inside http { }
server_tokens off;                # hide nginx version

gzip on;
gzip_vary on;
gzip_min_length 1024;
gzip_types text/plain text/css text/xml application/javascript application/json application/xml image/svg+xml;

keepalive_timeout 65;
client_max_body_size 64M;         # upload limit (match PHP upload_max_filesize)
```

---

## 6. Troubleshooting

| Symptom | Likely cause / fix |
|---------|--------------------|
| `502 Bad Gateway` (PHP) | PHP-FPM down or wrong socket: `ls /run/php/` then `sudo systemctl restart php8.3-fpm` |
| `502 Bad Gateway` (proxy) | App not listening: `ss -tlnp \| grep 3000`, check `pm2 logs` |
| `413 Request Entity Too Large` | Raise `client_max_body_size` |
| `404` on Laravel/WordPress routes | Missing `try_files ... /index.php` |
| PHP file downloads instead of running | `location ~ \.php$` block missing or site not enabled |
| `conflicting server name` warning | Same `server_name` in two enabled files — remove one |
| Changes ignored | Forgot `sudo nginx -t && sudo systemctl reload nginx`, or default site still enabled |
