# 从开源版同步框架升级（不覆盖个人笔记）

[English](en/upgrading.md)

当你用 HumblePen 模板建好自己的个人知识库（例如同级目录的私有仓库）并积累了一批笔记后，开源版后续会继续优化采集器、检索工具、脱敏脚本与网站主题。为避免直接 `git merge` 引起个人笔记冲突，HumblePen 将目录清晰划分为**引擎层**与**内容层**。

## 目录边界

| 类别 | 包含路径 | 同步策略 |
| --- | --- | --- |
| **引擎层（可从开源版安全拉取）** | `.vitepress/`、`scripts/`、`.agents/`、`deploy/`、`tests/`、`examples/`、`guide/`、`.github/`、`package.json`、`package-lock.json` | 按路径从 `upstream` 覆盖或合入 |
| **内容层（个人库独占）** | `docs/`、`daily/`、`en/docs/`、`en/daily/`、`index.md`、`updates.md`、`en/index.md`、`en/updates.md` | 绝不从开源版覆盖 |
| **本地私有层（不入 Git）** | `.private/`（采集配置、私有脱敏词表、收件箱快照） | 仅留本机，同步零影响 |

## 标准升级步骤

1. **首次关联开源上游仓库（仅需执行一次）**：
   ```sh
   git remote add upstream <HUMBLEPEN_OPENSOURCE_REPO_URL>
   git fetch upstream
   ```
2. **在干净的工作区创建升级分支，仅拉取引擎层路径**：
   ```sh
   git status --short
   git switch -c chore/upgrade-humblepen-engine
   git fetch upstream
   git checkout upstream/main -- \
     .vitepress scripts .agents deploy tests examples guide .github package.json package-lock.json
   ```
3. **审阅差异并全量验证**：
   ```sh
   git diff --stat
   npm ci
   npm run sync:index -- --check
   npm run check
   npm test
   npm run build
   npm run check:site
   ```
4. **确认个人笔记未受影响后合并回 `main`**：
   - 若使用了自托管私有服务器（L3），按 [SK-004](../docs/skills/SK-004.md) 同步更新服务器私有副本中的 `deploy/server/update.py` 后再推送。
   - 若你在个人库中自定义过 `.vitepress/theme/style.css` 或 `AGENTS.md`，可用 `git diff` 逐块审阅并保留个人定制。
