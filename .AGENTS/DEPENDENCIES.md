# Dependencies / الاعتماديات

Everything outside this repository that the project pulls in. All of it is free and open source; the budget is zero.
كل حاجة من بره الـ repo المشروع بيجيبها. كلها مجانية ومفتوحة المصدر، والميزانية صفر.

## Server scripts (`scripts/`) / سكربتات السيرفر

| What / إيه | Source / المصدر | Used by / مين بيستخدمه | Notes / ملاحظات |
|---|---|---|---|
| Ubuntu 22.04 / 24.04 packages (nginx, mysql-server, php-fpm, ufw, fail2ban, certbot, supervisor, rabbitmq-server, unattended-upgrades) | Ubuntu archive | all scripts | `apt_install` in common.sh |
| PHP 8.3 (if Ubuntu lacks the version) | `ppa:ondrej/php` | lemp-setup.sh | Only added when needed / بيتضاف بس لو محتاجه |
| Composer 2 | getcomposer.org (installer signature checked) | lemp-setup.sh | |
| Node.js 22 LTS | deb.nodesource.com | node-setup.sh, n8n-setup.sh | `NODE_MAJOR` to change |
| PM2 | npm | node-setup.sh | Startup as the app user, not root |
| MongoDB 8.0 + mongosh | repo.mongodb.org (key pgp.mongodb.com) | node-setup.sh | Codename detected, not hard-coded |
| n8n | npm (`n8n@$N8N_VERSION`) | n8n-setup.sh | SQLite or PostgreSQL only |
| Let's Encrypt | certbot `--nginx` | ssl-setup.sh, lemp, node, n8n | Free certificates, auto-renew timer |

## Docker images (`docker/`) / صور Docker

| Image | Stack | Notes |
|---|---|---|
| `php:8.3-apache`, `php:8.3-fpm`, `php:8.3-fpm-alpine` | php-apache-mysql, php-nginx-mysql, laravel | |
| `node:22-alpine` | node-mysql, node-mongo | |
| `mysql:8.4` | all MySQL stacks + Laravel CI | LTS line |
| `mongo:8` | node-mongo | |
| `nginx:stable-alpine` | php-nginx-mysql, laravel | |
| `redis:7-alpine` | laravel + Laravel CI | |
| `mlocati/php-extension-installer` | laravel Dockerfile | Installs PHP extensions with their system libraries |
| `composer:2` | laravel Dockerfile | Binary copied in |
| `phpmyadmin`, `mongo-express`, `axllent/mailpit` | `tools` profile only | Bound to 127.0.0.1 / بيسمعوا على 127.0.0.1 بس |

## GitHub Actions / أكشنز GitHub

| Action | Where | Notes |
|---|---|---|
| `actions/checkout@v4` | all workflows | |
| `actions/setup-node@v4`, `actions/cache@v4` | node, laravel pipelines | |
| `shivammathur/setup-php@v2` | laravel pipeline | |
| `appleboy/ssh-action@v1` | all deploy pipelines | Pinned to v1, not `@master` |
| `actions/configure-pages@v5`, `actions/upload-pages-artifact@v3`, `actions/deploy-pages@v4` | pages.yml | Publishes the Brain |
| ShellCheck (preinstalled on ubuntu-latest), actionlint (download script from rhysd/actionlint) | lint.yml | |

## Brain viewer (`brain/`) / عارض الـ Brain

- **EN:** No runtime dependencies. Plain HTML, CSS and JavaScript with a small built-in Markdown renderer and its own isometric scene engine (`stage.js`: CSS animations + SVG SMIL); no CDN, no build step, no tracking.
- **AR:** مفيش اعتماديات وقت التشغيل. HTML و CSS و JavaScript عادي، ومعاهم Markdown renderer صغير ومحرّك مشاهد isometric خاص بيه (`stage.js`: أنيميشن CSS و SVG SMIL)؛ من غير CDN ولا build ولا تتبع.
- **EN:** `glyphs.js` holds 56 icons copied from [Lucide](https://lucide.dev) (ISC license, notice kept in the file).
- **AR:** `glyphs.js` فيه 56 أيقونة متنسخة من [Lucide](https://lucide.dev) (رخصة ISC، والإشعار موجود في الملف).
