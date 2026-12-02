# Upgrading your personal library from upstream

[简体中文](../upgrading.md)

After creating your personal knowledge base from HumblePen and accumulating notes, you can pull engine improvements (collectors, CLI search, redaction checks, VitePress theme) without colliding with your personal notes by keeping engine paths and content paths strictly separate.

## Directory boundaries

| Layer | Paths | Upgrade strategy |
| --- | --- | --- |
| **Engine layer (safe to sync)** | `.vitepress/`, `scripts/`, `.agents/`, `deploy/`, `tests/`, `examples/`, `guide/`, `.github/`, `package.json`, `package-lock.json` | Update selectively from `upstream` |
| **Content layer (personal only)** | `docs/`, `daily/`, `en/docs/`, `en/daily/`, `index.md`, `updates.md`, `en/index.md`, `en/updates.md` | Never overwrite from upstream |
| **Local private layer (git-ignored)** | `.private/` (`sources.json`, `redact-rules.json`, `inbox/`) | Local only, untouched by Git |

## Standard upgrade steps

1. **Add the open-source upstream remote once**:
   ```sh
   git remote add upstream <HUMBLEPEN_OPENSOURCE_REPO_URL>
   git fetch upstream
   ```
2. **Pull only engine paths on a clean branch**:
   ```sh
   git status --short
   git switch -c chore/upgrade-humblepen-engine
   git fetch upstream
   git checkout upstream/main -- \
     .vitepress scripts .agents deploy tests examples guide .github package.json package-lock.json
   ```
3. **Review and verify everything before merging into `main`**:
   ```sh
   git diff --stat
   npm ci
   npm run sync:index -- --check
   npm run check
   npm test
   npm run build
   npm run check:site
   ```
4. If you operate a self-hosted private server (L3), update the server's private copy of `deploy/server/update.py` before pushing changes that alter published page patterns.
