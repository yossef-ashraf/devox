# Git Commands — Practical Reference

Grouped by *what you are trying to do*, not alphabetically.

## Setup

```bash
git config --global user.name  "Your Name"
git config --global user.email "you@example.com"
git config --global init.defaultBranch main
git config --global pull.rebase false        # or true, but pick one
git config --global core.autocrlf input      # Linux/macOS; on Windows use "true" + a .gitattributes
```

## Start

```bash
git init                                     # new repo in current folder
git clone git@github.com:org/repo.git        # clone (SSH)
git clone -b develop --depth 1 <url> app     # one branch, shallow, into ./app
```

## Daily work

```bash
git status -sb                               # short status + branch
git diff                                     # unstaged changes
git diff --staged                            # what will be committed
git add -p                                   # stage hunk by hunk (review as you go)
git commit -m "feat: add login throttle"
git push -u origin feature/login             # first push of a new branch
git pull                                     # fetch + merge
```

## Branches

```bash
git switch -c feature/x                      # create + switch
git switch main                              # switch
git branch -a                                # list local + remote
git branch -d feature/x                      # delete merged branch
git push origin --delete feature/x           # delete remote branch
git fetch --prune                            # drop refs to deleted remote branches
```

## Merge / rebase / conflicts

```bash
git merge feature/x
git rebase main                              # replay your branch on top of main
git status                                   # shows conflicted files
# edit files, then:
git add <file> && git rebase --continue      # or: git merge --continue
git merge --abort                            # bail out
git rebase --abort
```

## Undo — pick the right tool

| Situation | Command | Safe on pushed commits? |
|-----------|---------|-------------------------|
| Discard edits in a file | `git restore <file>` | ✅ |
| Unstage a file | `git restore --staged <file>` | ✅ |
| Fix last commit message / add forgotten file | `git commit --amend` | ❌ (rewrites) |
| Undo last commit, keep changes staged | `git reset --soft HEAD~1` | ❌ |
| Undo last commit, throw changes away | `git reset --hard HEAD~1` | ❌ |
| Undo a commit that is already pushed | `git revert <sha>` | ✅ |
| Copy one commit onto current branch | `git cherry-pick <sha>` | ✅ |
| "I lost a commit" | `git reflog` then `git switch -c rescue <sha>` | ✅ |

## Stash

```bash
git stash push -m "wip"                      # shelve changes
git stash list
git stash pop                                # re-apply + drop
```

## Inspect history

```bash
git log --oneline --graph --decorate -20
git log -p -- path/to/file                   # history of one file with diffs
git blame -L 10,30 file.php                  # who changed lines 10–30
git show <sha>
```

## Remotes

```bash
git remote -v
git remote set-url origin git@github.com:org/repo.git    # switch HTTPS → SSH
```

## Stop tracking files already committed (after adding to .gitignore)

```bash
git rm -r --cached .env node_modules
git commit -m "chore: stop tracking ignored files"
```

## Server-side gotchas

```bash
# "detected dubious ownership in repository"
git config --global --add safe.directory /var/www/app

# Make the working tree exactly match the remote (destroys local changes!)
git fetch origin && git reset --hard origin/main && git clean -fd
```

See also: [ssh-deploy-keys.md](ssh-deploy-keys.md) · [release-tags.md](release-tags.md)
