# Server ↔ GitHub Access with SSH Deploy Keys

Use this when `git pull` on a server fails with:

```
ERROR: Repository not found.
fatal: Could not read from remote repository.
# or
Permission denied (publickey).
```

A **deploy key** is an SSH key that grants one server access to **one repository**.
It is safer than putting your personal key or a token on the server.

---

## 1. Create a dedicated key on the server

```bash
# One key per repo — name it after the project
ssh-keygen -t ed25519 -C "deploy@my-project" -f ~/.ssh/my-project -N ""
cat ~/.ssh/my-project.pub      # copy this
```

## 2. Add it to GitHub

Repository → **Settings → Deploy keys → Add deploy key** → paste the `.pub` content.
Leave **Allow write access** unchecked unless the server must push.

## 3. Tell SSH which key to use (survives reboots — no ssh-agent needed)

```bash
cat >> ~/.ssh/config <<'EOF'
Host github-my-project
    HostName github.com
    User git
    IdentityFile ~/.ssh/my-project
    IdentitiesOnly yes
EOF
chmod 600 ~/.ssh/config ~/.ssh/my-project
```

The alias (`github-my-project`) lets you keep **different keys for different repos** on the same
server — GitHub refuses to reuse one deploy key across repositories.

## 4. Point the repo at the alias and test

```bash
ssh -T git@github-my-project          # expect: "Hi org/repo! You've successfully authenticated"

cd /var/www/my-project
git remote set-url origin git@github-my-project:org/repo.git
git fetch && git pull
```

New clone: `git clone git@github-my-project:org/repo.git /var/www/my-project`

---

## Common follow-up problems

| Error | Fix |
|-------|-----|
| `untracked working tree files would be overwritten by checkout` | Back them up, then `git clean -fd` (deletes untracked files!) and checkout again |
| `pathspec 'branch' did not match` | Branch only exists remotely and wasn't fetched: `git fetch origin && git switch branch` |
| `detected dubious ownership` | `git config --global --add safe.directory /var/www/my-project` |
| `Host key verification failed` (CI / first run) | `ssh-keyscan github.com >> ~/.ssh/known_hosts` |
| Works as you, fails in CI/cron | The job runs as a different user — the key + `~/.ssh/config` must belong to *that* user |

## Quick cheat-sheet

| Command | Purpose |
|---------|---------|
| `git remote -v` | Show remote URLs |
| `git remote set-url origin <url>` | Change remote |
| `ssh -T git@github.com` | Test GitHub authentication |
| `ssh -vT git@github.com` | Same, verbose — shows which key is offered |
| `ssh-keygen -t ed25519 -f ~/.ssh/name` | New key pair |
| `eval "$(ssh-agent -s)" && ssh-add ~/.ssh/name` | Load a key for the current shell only |
