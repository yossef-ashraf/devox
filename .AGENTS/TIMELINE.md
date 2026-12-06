# Timeline / التسلسل الزمني

Newest first. Add an entry for every large change.
الأحدث الأول. ضيف محطة لكل تغيير كبير.

## 2026-12-06 — Animated scenes in every guide / مشاهد متحركة في كل دليل
tags: brain, stage, design
- **EN:** Every guide now opens with an animated isometric scene (blocks, databases, a laptop, moving request packets). Each of the 73 steps has its own scene; Back/Next, the step buttons and the ← → keys move through them, R replays and Space pauses.
- **AR:** كل دليل بقى بيبدأ بمشهد isometric متحرك (بلوكات وداتابيز ولابتوب وطلبات ماشية). كل خطوة من الـ 73 ليها مشهد، والتنقل بـ رجوع/الجاي وأزرار الخطوات والأسهم ← →، و R للإعادة و Space للإيقاف.

## 2026-12-05 — The Brain and GitHub Pages / الـ Brain و GitHub Pages
tags: brain, docs, pages
- **EN:** Added `.AGENTS/` (brain.json, 16 bilingual guides, tree code, dependencies, this timeline) and `brain/`, a static viewer with search, Arabic/English, dark mode and a system map. `pages.yml` publishes it to GitHub Pages on every push to master.
- **AR:** اتضاف `.AGENTS/` (brain.json و 16 دليل بلغتين وشجرة الكود والاعتماديات والتسلسل ده) و `brain/`، عارض static فيه بحث وعربي/إنجليزي ووضع ليلي وخريطة للنظام. و `pages.yml` بينشره على GitHub Pages مع كل push على master.
- **EN:** Client names, client domains and a real server IP were removed from the whole git history (history rewritten, force-pushed).
- **AR:** أسامي العملاء ودوميناتهم و IP سيرفر حقيقي اتشالوا من كل تاريخ git (التاريخ اتكتب من جديد واتعمله force push).

## 2026-12-05 — Full refactor / إعادة هيكلة كاملة
tags: refactor, scripts, docker, pipelines, security
- **EN:** Repository reorganised into `scripts/`, `docker/`, `pipelines/` and `docs/`. Setup scripts rewritten on a shared `lib/common.sh`: idempotent, fail-fast with line numbers, `--config` files, no hard-coded passwords, Ubuntu 22.04/24.04.
- **AR:** الـ repo اتقسم لـ `scripts/` و `docker/` و `pipelines/` و `docs/`. سكربتات التجهيز اتكتبت من جديد على `lib/common.sh` مشترك: تتعاد من غير مشاكل، وتقف أول ما تفشل وتقول السطر، وبتقبل `--config`، ومن غير باسوردات متثبتة، وعلى Ubuntu 22.04/24.04.
- **EN:** Docker stacks updated (PHP 8.3, Node 22, MySQL 8.4, Mongo 8), databases bound to localhost, health checks, a real Laravel Dockerfile. Pipelines no longer deploy pull requests. Docs merged and refreshed. Lint workflow added.
- **AR:** Docker اتحدّث (PHP 8.3 و Node 22 و MySQL 8.4 و Mongo 8)، والداتابيز على localhost بس، و health checks، و Dockerfile حقيقي لـ Laravel. والـ pipelines مبقتش بتنشر الـ pull requests. والأدلة اتدمجت واتحدّثت. واتضاف workflow للفحص.

## 2026-08-30 — Workspace organised / تنظيم المساحة
tags: chore
- **EN:** Files grouped into folders; Reverb WebSocket notes added.
- **AR:** الملفات اتجمعت في فولدرات؛ واتضافت ملاحظات Reverb WebSocket.

## 2025-10-09 — Scripts, pipelines and docs / سكربتات و pipelines وأدلة
tags: scripts, pipelines, docs
- **EN:** First setup scripts (LEMP, Node, n8n), CI/CD templates, git, MySQL, SSL, Nginx and tools guides.
- **AR:** أول سكربتات تجهيز (LEMP و Node و n8n)، وقوالب CI/CD، وأدلة git و MySQL و SSL و Nginx والأدوات.

## 2025-02-01 — First commit / أول commit
tags: start
- **EN:** The repository started with a single CI/CD pipeline and a deploy script.
- **AR:** الـ repo بدأ بـ pipeline واحد لـ CI/CD وسكربت نشر.
