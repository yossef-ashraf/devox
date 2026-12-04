# CI/CD Pipelines — GitHub Actions → SSH → Server

Copy-paste templates that deploy a project to your own server on every push to `main`.

| Template | Use for | What runs on GitHub | What runs on the server |
|----------|---------|---------------------|-------------------------|
| [`basic/`](basic) | WordPress, static, plain PHP | nothing | `git reset --hard origin/main` |
| [`node/`](node) | Express, Next.js, Nuxt, React SSR | `npm ci`, lint, test, build | `npm ci` (if deps changed), build, `pm2 reload` |
| [`laravel/`](laravel) | Laravel | tests on MySQL + Redis | composer, assets, `down`, migrate, optimize, `up`, `queue:restart` |

```
How it works

  git push main ──► GitHub Actions ──► tests pass? ──► SSH into server ──► .scripts/deploy.sh
                         │                                                   (inside your repo)
  pull request  ──►  tests only (never deploys)
```

---

## 1. Copy the template into your project

```bash
# from your project root, e.g. for Laravel:
cp -r devops-quick-server/pipelines/laravel/.github  .
cp -r devops-quick-server/pipelines/laravel/.scripts .
chmod +x .scripts/deploy.sh
git add .github .scripts && git commit -m "ci: add deploy pipeline" 
```

> Using `master` instead of `main`? Change `branches: [main]` and `BRANCH=main` in the workflow.

## 2. Prepare the server (once)

The project must already be cloned on the server, and the server must be able to `git fetch`:

```bash
ssh user@server
git clone git@github.com:org/repo.git /var/www/my-app     # needs a deploy key → docs/git/ssh-deploy-keys.md
cd /var/www/my-app && cp .env.example .env && nano .env    # Laravel / Node: real config
```

Tip: [`scripts/lemp-setup.sh`](../scripts/lemp-setup.sh) and [`scripts/node-setup.sh`](../scripts/node-setup.sh)
do the clone + Nginx + DB for you.

## 3. Create an SSH key for GitHub Actions → server

On **your machine** (not the server):

```bash
ssh-keygen -t ed25519 -C "github-actions" -f ./gha_deploy -N ""
ssh-copy-id -i ./gha_deploy.pub user@server       # or append it to ~/.ssh/authorized_keys on the server
ssh -i ./gha_deploy user@server 'echo ok'         # test
```

## 4. Add repository secrets

GitHub repo → **Settings → Secrets and variables → Actions → New repository secret**

| Secret | Example | Notes |
|--------|---------|-------|
| `SSH_HOST` | `203.0.113.10` | Server IP or hostname |
| `SSH_USERNAME` | `deploy` | User that owns the project files |
| `SSH_PRIVATE_KEY` | contents of `gha_deploy` | The **private** key, including `BEGIN/END` lines |
| `SSH_PATH` | `/var/www/my-app` | Project folder on the server |
| `SSH_PORT` | `22` | Optional |

Then delete the local `gha_deploy` files.

> Password login instead of a key? Replace `key:` with `password: ${{ secrets.SSH_PASSWORD }}` —
> but keys are strongly recommended.

## 5. (Optional) Require approval before production deploys

Settings → **Environments → production → Required reviewers**. The `deploy` job waits for a click.

---

## Deploy script options

Every `deploy.sh` auto-detects the repo folder and reads optional env vars — set them in the workflow's
`script:` line, e.g. `LOW_MEMORY=1 BRANCH=main bash ./.scripts/deploy.sh`.

| Script | Variable | Purpose |
|--------|----------|---------|
| all | `BRANCH` | Branch to deploy (default `main`) |
| basic | `POST_DEPLOY` | Extra command, e.g. `"wp cache flush"` |
| node | `APP_NAME` | pm2 process name (default: folder name) |
| node | `LOW_MEMORY=1` | Stop the app while building (≤2 GB RAM servers) |
| node | `FORCE=1` | Rebuild even if no new commits |
| laravel | `BYPASS_SECRET` | Visit `https://site/<secret>` during maintenance |
| laravel | `PHP_FPM_SERVICE` | e.g. `php8.3-fpm` — reload to clear OPcache (needs passwordless sudo) |
| laravel | `SKIP_ASSETS=1` | Skip `npm run build` |

Run a deploy by hand on the server: `cd /var/www/my-app && bash .scripts/deploy.sh`

---

## Troubleshooting

| Error in the Actions log | Fix |
|--------------------------|-----|
| `ssh: handshake failed` / `unable to authenticate` | Wrong `SSH_PRIVATE_KEY` or the public key isn't in the server's `authorized_keys` |
| `dial tcp ...: i/o timeout` | Firewall / wrong `SSH_PORT` / wrong `SSH_HOST` |
| `Permission denied (publickey)` during `git fetch` | The **server** can't reach GitHub — add a deploy key ([guide](../docs/git/ssh-deploy-keys.md)) |
| `detected dubious ownership` | Handled by the script; otherwise `git config --global --add safe.directory <path>` |
| `pm2: command not found` / `npm: command not found` | Node installed via nvm — add `source ~/.nvm/nvm.sh` before the deploy line |
| `.env` missing | Create it on the server; it's never in git |
| Laravel stuck in maintenance after a failure | Intentional (half-applied deploy). Fix and re-run, or `php artisan up` |
