# Tree code / شجرة الكود

Every tracked folder and file, and why it exists. Update this file when you add, move or delete files.
كل فولدر وملف متتبع، وموجود ليه. حدّث الملف ده لما تضيف أو تنقل أو تمسح ملفات.

```text
devox/
├── README.md                     Front page: what's inside + quick start        | الصفحة الرئيسية
├── AGENTS.md                     Rules for AI agents (read the Brain first)     | قواعد وكلاء الـ AI
├── .editorconfig                 Indent / charset / final newline rules         | قواعد المسافات والترميز
├── .gitattributes                Forces LF for scripts (CRLF breaks bash)       | يجبر LF للسكربتات
├── .gitignore                    .env, keys, node_modules, vendor, _old_+ver/    | ملفات مش بتترفع
│
├── .github/workflows/
│   ├── lint.yml                  ShellCheck + compose config + actionlint       | بوابة الجودة
│   └── pages.yml                 Publishes brain/ + .AGENTS to GitHub Pages     | ينشر الـ Brain
│
├── .AGENTS/                      The Brain (data)                               | الـ Brain (البيانات)
│   ├── brain.json                Modules, guide ids, doc list                   | فهرس الـ modules
│   ├── TREECODE.md               This file                                      | الملف ده
│   ├── DEPENDENCIES.md           Outside packages, repos, images, actions       | الاعتماديات الخارجية
│   ├── TIMELINE.md               History of the repository                      | تاريخ الـ repo
│   └── guides/<module>/<id>.json Bilingual guides (en + ar)                     | الأدلة بلغتين
│
├── brain/                        The Brain viewer (static site, no build)       | عارض الـ Brain
│   ├── index.html                Shell + sidebar                                | الهيكل
│   ├── style.css                 Light/dark, RTL, module colours                | التنسيق
│   ├── app.js                    Router, guide player, docs, map, search        | المنطق
│   ├── stage.js                  Animated isometric scenes (SVG, no libraries)  | المشاهد المتحركة
│   └── glyphs.js                 Lucide icons used inside the scenes            | الأيقونات
│
├── scripts/                      Server setup (Ubuntu 22.04 / 24.04)            | تجهيز السيرفر
│   ├── lib/common.sh             Shared helpers: logging, args, apt, nginx,     | الدوال المشتركة
│   │                             mysql, node, certbot, ufw, summary
│   ├── server-bootstrap.sh       Fresh server: user, SSH, UFW, fail2ban, swap   | سيرفر جديد
│   ├── lemp-setup.sh             Nginx + PHP-FPM + MySQL (+ Laravel/WordPress)  | PHP كامل
│   ├── node-setup.sh             Node 22 + PM2 + Nginx proxy (+ MySQL/MongoDB)  | Node كامل
│   ├── n8n-setup.sh              n8n as a hardened systemd service              | n8n
│   ├── rabbitmq-setup.sh         RabbitMQ + Supervisor queue workers            | RabbitMQ
│   ├── ssl-setup.sh              Let's Encrypt for an existing site             | شهادة SSL
│   ├── examples/*.env            Ready config files for --config                | ملفات إعداد جاهزة
│   └── README.md                 Options, examples, old → new table             | الشرح
│
├── docker/                       Local development stacks (Compose v2)          | بيئات تطوير محلية
│   ├── php-apache-mysql/         PHP 8.3 Apache + MySQL 8.4 (+ phpMyAdmin)      |
│   ├── php-nginx-mysql/          PHP-FPM + Nginx + MySQL                        |
│   ├── node-mysql/               Node 22 + MySQL                                |
│   ├── node-mongo/               Node 22 + MongoDB 8 (+ mongo-express)          |
│   ├── laravel/                  Multi-stage Dockerfile, queue, scheduler,      | Laravel كامل
│   │                             Redis, Mailpit, Xdebug
│   └── README.md                 Ports, profiles, commands                      |
│
├── pipelines/                    GitHub Actions deploy templates                | قوالب النشر
│   ├── basic/                    git reset only (static, WordPress)             |
│   ├── node/                     test + build, then pm2 reload                  |
│   ├── laravel/                  tests on MySQL/Redis, then artisan deploy      |
│   │   ├── .github/workflows/deploy.yml   runs on GitHub                        | بيشتغل على GitHub
│   │   └── .scripts/deploy.sh             runs on your server                   | بيشتغل على السيرفر
│   └── README.md                 Secrets, setup, troubleshooting                |
│
└── docs/                         Knowledge base                                 | المكتبة
    ├── quick-reference.md
    ├── server/   nginx.md · ssl.md · installation.md
    ├── git/      commands.md · ssh-deploy-keys.md · release-tags.md
    ├── laravel/  reverb-websocket.md · rabbitmq.md
    └── tools/    mysql.md · n8n.md · strapi.md · apache-benchmark.md · file-monitoring.md
```

## How the parts connect / الأجزاء بتتربط إزاي

- **EN:** Every `scripts/*.sh` file sources `scripts/lib/common.sh`; nothing else is shared. Pipelines never call the setup scripts: you set the server up once with `scripts/`, then the pipeline runs `.scripts/deploy.sh` inside your own project on every push. Docker stacks are for your laptop and are independent of both.
- **AR:** كل سكربت في `scripts/` بيعمل source لـ `scripts/lib/common.sh`، ومفيش حاجة تانية مشتركة. الـ pipelines عمرها ما بتنادي سكربتات التجهيز: انت بتجهّز السيرفر مرة واحدة بـ `scripts/`، وبعدها الـ pipeline بيشغّل `.scripts/deploy.sh` جوه مشروعك مع كل push. و Docker لجهازك انت، ومستقل عن الاتنين.

## Not tracked / مش متتبع

- **EN:** `_old_+ver/` is a local archive of the pre-2026 files and is git-ignored. Never commit it: it contains private material.
- **AR:** `_old_+ver/` أرشيف محلي للملفات القديمة قبل 2026 ومتجاهل في git. أوعى ترفعه: فيه حاجات خاصة.
