# Tags & GitHub Releases

## Create and publish a release tag

```bash
git switch main && git pull
git tag -a v1.2.0 -m "Release v1.2.0"      # annotated tag (preferred for releases)
git push origin v1.2.0
gh release create v1.2.0 --generate-notes  # optional: GitHub CLI creates the release page
```

Use [semantic versioning](https://semver.org): `vMAJOR.MINOR.PATCH`.

| Valid | Invalid |
|-------|---------|
| `v1.0.0`, `1.0.0`, `v2.1.0-rc.1` | `version 1` (space), `v1..0` (double dot), `v1.0.0:` (colon), names ending in `.lock` |

## "Release can't be created" / "tag is invalid" — checklist

```bash
git tag --list                         # 1. does the tag exist locally?
git ls-remote --tags origin            # 2. does it exist on GitHub?
git push origin v1.2.0                 # 3. if not, push it
git show v1.2.0 --stat                 # 4. does it point at the commit you expect?
```

Other causes:

- A **branch** with the same name as the tag exists → rename one of them.
- A **tag protection / ruleset** blocks you → Settings → Rules → Rulesets.
- The tag already has a release → edit that release instead of creating a new one.

## Move or recreate a tag

```bash
git tag -d v1.2.0                      # delete locally
git push origin --delete v1.2.0        # delete on GitHub
git tag -a v1.2.0 <commit-sha> -m "Release v1.2.0"
git push origin v1.2.0
```

> ⚠️ Re-pointing a tag others already pulled confuses their clones and caches. Prefer releasing
> `v1.2.1` instead.

## Useful

```bash
git describe --tags --abbrev=0         # latest tag
git log v1.1.0..v1.2.0 --oneline       # what changed between two releases
git push origin --tags                 # push all local tags (careful: pushes everything)
```
