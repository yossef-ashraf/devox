# AGENTS.md — rules for AI agents / قواعد وكلاء الـ AI

## 1. Read the Brain first / اقرا الـ Brain الأول

- **EN:** Before changing anything, read `.AGENTS/brain.json`, `.AGENTS/TREECODE.md` and the guides of the module you are touching (`.AGENTS/guides/<module>/*.json`). The same content is published at https://yossef-ashraf.github.io/devox/.
- **AR:** قبل ما تغيّر أي حاجة، اقرا `.AGENTS/brain.json` و `.AGENTS/TREECODE.md` وأدلة الـ module اللي هتشتغل فيه (`.AGENTS/guides/<module>/*.json`). ونفس المحتوى منشور على https://yossef-ashraf.github.io/devox/.

## 2. Keep the Brain current / خلّي الـ Brain محدّث

- **EN:** If you add, move or delete a file, update `TREECODE.md`. If you add an outside package, image or action, update `DEPENDENCIES.md`. If a script's behaviour changes, update its guide. For large changes, add a `TIMELINE.md` entry.
- **AR:** لو ضفت أو نقلت أو مسحت ملف، حدّث `TREECODE.md`. لو ضفت باكدج أو صورة أو action من بره، حدّث `DEPENDENCIES.md`. لو تصرف سكربت اتغيّر، حدّث الدليل بتاعه. وللتغييرات الكبيرة، ضيف محطة في `TIMELINE.md`.

## 3. Two languages / لغتين

- **EN:** Every Brain text has `en` and `ar`. The Arabic is simple Egyptian Arabic; technical terms (Nginx, push, deploy) stay in English.
- **AR:** كل نص في الـ Brain ليه `en` و `ar`. العربي مصري بسيط، والمصطلحات التقنية (Nginx و push و deploy) بتفضل بالإنجليزي.

## 4. Scenes / المشاهد

- **EN:** A guide step may carry a `scene` (nodes, links, flows) that `brain/stage.js` draws. A step without one keeps the previous scene. Nodes: `block`, `db`, `device`, `zone`; positions are floor tiles (`at: [x, y]`, +x down-right, +y up-right). Keep 7+ tiles between block centres and keep labels short; long labels go on two lines with `\n`.
- **AR:** خطوة الدليل ممكن يكون معاها `scene` (nodes و links و flows) و `brain/stage.js` بيرسمه. الخطوة اللي مفيهاش بتفضل على المشهد اللي قبلها. الأنواع: `block` و `db` و `device` و `zone`؛ والأماكن بالبلاطات (`at: [x, y]`، و +x تحت يمين، و +y فوق يمين). سيب 7 بلاطات أو أكتر بين البلوكات وخلي الأسامي قصيرة؛ والطويلة اقسمها سطرين بـ `\n`.

## 5. Script rules / قواعد السكربتات

- **EN:** `set -Eeuo pipefail`, source `lib/common.sh`, idempotent (safe to re-run), no hard-coded passwords, never print secrets except in the final summary, LF line endings. Never `grep -q` in a pipeline (pipefail + SIGPIPE); use `grep ... >/dev/null`.
- **AR:** `set -Eeuo pipefail`، واعمل source لـ `lib/common.sh`، والسكربت يتعاد من غير مشاكل، ومن غير باسوردات متثبتة، ومتطبعش أسرار غير في الملخص الأخير، ونهايات سطور LF. وأوعى `grep -q` في pipeline (بسبب pipefail و SIGPIPE)؛ استخدم `grep ... >/dev/null`.

## 6. Privacy / الخصوصية

- **EN:** The repository is public. Never commit client names, real domains, real IPs, keys or `.env` files. Use `example.com` and `203.0.113.x`. Never commit `_old_+ver/`.
- **AR:** الـ repo عام. أوعى ترفع أسامي عملاء أو دومينات حقيقية أو IPs حقيقية أو مفاتيح أو ملفات `.env`. استخدم `example.com` و `203.0.113.x`. وأوعى ترفع `_old_+ver/`.

## 7. Check before you push / افحص قبل الـ push

```bash
for f in scripts/*.sh scripts/lib/common.sh pipelines/*/.scripts/*.sh; do bash -n "$f"; done
for d in docker/*/; do docker compose -f "${d}compose.yml" config -q; done
node -e 'for (const f of process.argv.slice(1)) JSON.parse(require("fs").readFileSync(f))' .AGENTS/brain.json .AGENTS/guides/*/*.json
```
