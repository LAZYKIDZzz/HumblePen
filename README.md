<p align="center">
  <img src=".vitepress/theme/brand/humblepen-icon.svg" width="80" height="80" alt="HumblePen 图标">
</p>

<h1 align="center">HumblePen 烂笔头</h1>

<p align="center">简体中文 · <a href="README.en.md">English</a></p>

<p align="center">把和 AI 聊出来的零散问答，沉淀成可脱敏、可检索、人和 AI 都能复用的纯 Markdown 知识库。</p>

---

## 这是什么？解决什么问题？

和 AI 排查问题、查命令、配部署时，高价值结论常常散在多轮对话里。过几天再碰到同类问题，要么翻聊天记录翻不到，要么重新问一遍，经验没有复利。

HumblePen 的核心工作方式很简单：

1. **按主题维护活笔记，而不是堆流水账**：每个可复用知识点分配一个长期稳定编号（`SK-001`、`SK-002`……）。后续追问、补适用条件或修正错误时，直接更新同一篇笔记，并在每日摘要（`daily/YYYY-MM-DD.md`）留痕。
2. **AI 帮你干脏活，人做最后把关**：只读采集器汇总多工具问答 → AI 去重检索、归并起草、自动同步清单 → 自动脱敏门禁校验 → 默认仅生成本地 Git diff，由你审阅后再提交。
3. **沉淀之后，人能搜、AI 也能反查**：笔记是纯 Markdown，本机终端（`npm run search`）、静态网站（中英文全文检索 + 目录筛选）和 Obsidian 都能直接读；在其他代码项目里，还能让 Coding Agent 以只读方式检索你已经验证过的笔记。

```text
多工具日常对话（Codex / Claude Code / Antigravity / Gemini / Pi / WorkBuddy / DeepSeek / 手动记录）
        │
        ▼  npm run collect  或  npm run capture
.private/inbox/YYYY-MM-DD.json（本地 600 权限，不入 Git）
        │
        ▼  AI 按 humblepen-daily 整理（先 npm run search 查重，再合并或新建 SK-NNN.md）
docs/skills/SK-NNN.md + daily/YYYY-MM-DD.md（英文问答自动归入 en/）
        │
        ▼  npm run sync:index  →  npm run check（内置脱敏 + 私有敏感词表）
人工审阅 git diff  →  npm run check:staged  →  git push
        │
        ▼
人查（npm run search / 静态站 / Obsidian） +  AI 跨项目只读反查（humblepen-recall）
```

---

## 第一步：5 分钟上手与初始化

### 1. 环境准备与本地预览

需要 **Node.js 22 或更新版本**。克隆或从模板创建自己的仓库后，在根目录运行：

```sh
npm ci
npm run dev
```

打开终端输出的地址，可以先体验自带的示例站点：
- 按 `⌘K` / `Ctrl+K` 搜 **「固定文字」**，查看中英文混合分词检索；
- 在首页目录试用**关键词实时筛选**、**主题筛选**和**排序**（最近补充 / 记录顺序 / 最久未复习）；
- 点顶部「每日更新」查看按日期归档的时间线。

### 2. 用虚构问答试跑一次完整整理（零配置）

在开始采自己的真实历史前，先用仓库自带的虚构问答 [examples/sample-qa.json](examples/sample-qa.json) 跑一遍流程，直观看看 AI 会怎样合并旧笔记、新建笔记和同步清单。

在**任意你常用的 AI 编码工具**（Codex、Claude Code、Antigravity、Gemini CLI、Pi、Cursor）中打开本仓库，发送：

> 阅读 `.agents/skills/humblepen-daily/SKILL.md`（Codex 可直接用 `$humblepen-daily`），使用 `examples/sample-qa.json` 整理 `2026-01-02` 的虚构问答。先用 `npm run search -- --json` 查重，按问答原语言写笔记，运行 `npm run sync:index` 和 `npm run check`，仅生成本地差异。

完成后用 `git status` 和 `git diff` 看看结果：它会在已有的 `SK-001` 补充新解释，并创建一篇新笔记和 `daily/2026-01-02.md`。熟悉流程后运行 `git checkout -- .` 清理试跑差异即可。

### 3. 初始化成你自己的知识库（`npm run init`）

准备正式使用时，运行初始化脚本：

```sh
# 交互式引导（推荐）：依次选择语言模式、是否清空示例笔记、是否生成本地 .private 配置模板
npm run init

# 也可以先用 --dry-run 预览，或用参数非交互执行：
npm run init -- --lang zh --clear-examples --setup-private --timezone Asia/Shanghai --dry-run
npm run init -- --lang both --clear-examples --setup-private --timezone Asia/Shanghai
```

参数说明：
- `--lang both|zh|en`：`both` 保留中英双语（默认，日常笔记自动按问答原语言分目录存放）；`zh` 仅保留中文站点；`en` 清理中文示例并保留英文区。
- `--clear-examples`：移除自带的 `SK-001`～`SK-004` 示例笔记与示例日摘要，并把清单重置为干净状态。
- `--setup-private`：创建 `700` 权限的 `.private/` 目录，并按 `600` 权限生成两份**不会入库**的本地配置模板：
  - `.private/sources.json`：配置你要采集的 AI 工具和授权项目路径；
  - `.private/redact-rules.json`：配置你的个人私有敏感词黑名单（公司名、内部代号、真实姓名等）。

---

## 第二步：日常怎么记录

HumblePen 提供两条互补的记录路径，你可以单独使用，也可以同时使用：

### 路径 A：多源自动采集昨日问答（推荐日常主流程）

如果你白天会交替使用多个 AI 工具，只需编辑一次 `.private/sources.json`（参考 [examples/sources.example.json](examples/sources.example.json)）：

```json
{
  "timeZone": "Asia/Shanghai",
  "sources": [
    {
      "name": "codex-main",
      "type": "codex",
      "enabled": true,
      "projects": ["/path/to/your-project"]
    },
    {
      "name": "claude-main",
      "type": "claude-code",
      "enabled": true,
      "projects": ["/path/to/your-project"]
    },
    {
      "name": "antigravity-main",
      "type": "antigravity",
      "enabled": true,
      "projects": ["/path/to/your-project"]
    }
  ]
}
```

配置好后（确保权限为 `chmod 600 .private/sources.json`），日常只需一条命令：

```sh
# 先试跑一次，核对各来源采集条数和状态（不写文件，不打印原文）
npm run collect -- --dry-run

# 正式采集昨日问答，多来源自动按时间归并去重写入 .private/inbox/YYYY-MM-DD.json
npm run collect

# 补采指定历史日期，或只采某个来源
npm run collect -- --date 2026-01-02
npm run collect -- --source claude-code

# 不写配置文件，临时用参数采单个工具
npm run collect -- --type claude-code --project /path/to/your-project --timezone Asia/Shanghai
```

#### 内置支持的采集适配器

| `--type` | 对应工具 | 默认读取位置 / 接口 | 说明 |
| --- | --- | --- | --- |
| `codex` | OpenAI Codex | 本机 `codex app-server` JSON-RPC | 精确匹配授权 `projects`，可选 `"archived": true` |
| `claude-code` | Claude Code | `~/.claude/projects/<slug>/*.jsonl` | 跳过纯工具返回与元消息，校验 `cwd` |
| `antigravity` | Antigravity | `~/.gemini/antigravity/brain/<id>/.system_generated/logs/` | 优先读 `transcript_full.jsonl`，自动剥离系统元标签 |
| `gemini` | Gemini CLI | `~/.gemini/tmp/<hash-or-dir>/chats/*.{json,jsonl}` | 同时兼容新版 JSONL 与旧版 JSON |
| `pi` | Pi Coding Agent | `~/.pi/agent/sessions/--<path>--/*.jsonl` | 按树结构沿活跃分支提取，忽略废弃分支 |
| `workbuddy` | WorkBuddy | `~/.workbuddy/projects/<slug>/*.jsonl` | 自动剥离 `<system-reminder>` 注入上下文 |
| `deepseek-harness` | DeepSeek Harness (`dsh`) | `~/.dsh/sessions/<id>/session*.jsonl` | 还原流式 `text/delta`；遇压缩 `.jsonl.zstd` 自动标 `partial` |
| `jsonl` | 任意新 JSONL 工具 | 自定义 `dataDir` + 字段路径映射 | 零改代码接入未来的新 Agent |
| `command` | 任意外部只读脚本 | `execFile` 执行本地命令 | 脚本按 `{ status, entries }` 输出到 stdout 即可接入 |

> 采集器均严格只读，只在终端输出条数与状态（`complete` / `partial`），**绝不向终端打印原始对话内容**。详见 [采集与自动化指南](guide/automation.md)。

### 路径 B：当下立刻记一条 / 导入外部对话（`npm run capture`）

不想等到第二天自动采集，刚踩完一个坑想马上记下来，或者想导入网页版 ChatGPT / 本地整理的 Markdown 问答：

```sh
# 1) 即时录入单条问答（默认写入今日快照，并与当日已有条目自动去重合并）
npm run capture -- \
  -q "为什么 grep -F 不把点号当正则？" \
  -a "因为 -F 启用固定字符串模式，把模式按普通字面文字匹配。" \
  --timezone Asia/Shanghai

# 2) 从 Markdown（支持 问题:/答案: 或 Q:/A:）、通用 JSON 或 ChatGPT conversations.json 导入
npm run capture -- --from /path/to/notes.md --date 2026-01-02 --timezone Asia/Shanghai
npm run capture -- --from /path/to/conversations.json --date 2026-01-02 --timezone Asia/Shanghai
```

### 交给 AI 整理、自动同步清单与脱敏校验

快照写入 `.private/inbox/YYYY-MM-DD.json` 后，在任意 Coding Agent 中运行：

> 按 `.agents/skills/humblepen-daily/SKILL.md` 整理 `.private/inbox/2026-01-02.json` 的问答：先用 `npm run search -- --json` 查重，合并既有条目或新建笔记，更新每日摘要，再运行 `npm run sync:index` 和 `npm run check`，仅保留本地差异供我审阅。

AI 完成起草后，建议用 1 分钟走完人工审阅与同步闭环：

```sh
# 1. 核对内容准确性与语义脱敏（是否能反推出公司、业务或私有环境）
git status --short
git diff

# 2. 按路径显式暂存本次笔记、清单和每日摘要，并跑暂存区安全检查
git add -- docs/skills/SK-005.md docs/个人技能记录清单.md daily/2026-01-02.md
npm run check:staged

# 3. 确认无误后提交并推送
git commit -m "docs: update knowledge notes"
git push origin HEAD:refs/heads/main
```

#### 配置个人私有敏感词表（强烈推荐）

内置校验 [check-content.mjs](scripts/check-content.mjs) 会自动拦截真实用户目录（`/Users/`、`/home/`、`C:\`）、私钥与 Token、私人聊天链接、非示例邮箱、内网域名、非文档 IP 以及未经替换的绝对路径。

在此基础上，你可以在 `.private/redact-rules.json`（参考 [examples/redact-rules.example.json](examples/redact-rules.example.json)，权限须 `chmod 600`）中追加**只有你自己知道的业务敏感词**，以及少量你想显式放行的通用系统路径：

```json
{
  "forbiddenLiterals": ["你的公司名", "内部项目代号"],
  "forbiddenPatterns": ["\\bTICKET-[0-9]{4,}\\b"],
  "allowedPaths": ["/dev/null"]
}
```

`npm run check` 与 `npm run check:staged` 会自动加载该文件，命中时**只报文件名和行号，绝不回显敏感词原文**。

> 想设为每天早上自动跑？查看 [定时任务提示词与本机 cron 指南](guide/scheduled-prompt.md) 与 [Git 同步指南](guide/git-sync.md)。

---

## 第三步：怎么查询与复用

### 1. 终端秒查（`npm run search`）

不用开浏览器，在仓库根目录直接检索（与网站使用同一套中文分词器）：

```sh
npm run search -- 固定文字                   # 关键词全文检索（中英文、命令参数皆可）
npm run search -- --lang en grep            # 限定语言（zh / en / all）
npm run search -- --category 命令行          # 按主题分类筛选
npm run search -- --needs-review            # 只看标有「待确认」的未闭环笔记
npm run search -- --id SK-001               # 按编号直接输出单篇完整内容
npm run search -- --json --limit 5 grep     # 输出结构化 JSON（供脚本或 AI 消费）
```

### 2. 网页端浏览与本地 Markdown 直读

- **网页端（`npm run dev` 或线上站点）**：
  - `⌘K` / `Ctrl+K` 全文检索问题、答案正文与代码块；
  - 首页目录支持**实时关键词过滤**、**主题下拉**、**「待确认」一键筛选**（存在未确认条目时自动显示数量），以及按**最近补充 / 记录顺序 / 最久未复习**排序。
- **纯 Markdown 直读**：所有笔记都在 `docs/skills/`（英文在 `en/docs/skills/`），无专有格式锁死，可直接用 Obsidian 或任意编辑器打开阅读。

### 3. 让 AI 在其他代码项目里自动翻你的「烂笔头」

在其他业务项目排查问题时，可以把本机 HumblePen 挂载为 AI 的只读经验库。将下面 3 行加到全局或目标项目的 `AGENTS.md` / `CLAUDE.md`（把 `/path/to/humblepen` 替换为你的本地路径）：

```markdown
- 排查通用命令行、运维、部署或工具问题前，先只读检索我的 HumblePen 知识库：
  `node /path/to/humblepen/scripts/search-notes.mjs --json --limit 5 <关键词>`
- 仅按需读取命中的 1–2 篇：`node /path/to/humblepen/scripts/search-notes.mjs --json --id <SK-NNN>`
- 严禁读取 `/path/to/humblepen/.private/`，严禁在查询时修改知识库。
```

完整说明见 [查询与 AI 反查指南](guide/recall.md) 与 [humblepen-recall Skill](.agents/skills/humblepen-recall/SKILL.md)。

---

## 第四步：按需发布与个人库同步升级

### 发布方式速选

| 场景 | 推荐方案 | 运维成本 | 指南 |
| --- | --- | --- | --- |
| **公开分享** | GitHub Pages（GitHub Actions 自动校验并发布） | 零服务器 | [GitHub Pages 部署笔记](docs/skills/SK-003.md) |
| **私有 L1：仅本机看** | `npm run search` / `npm run dev` / Obsidian 打开 `docs/` | 零部署 | [私有部署选择](guide/private-server.md) |
| **私有 L2：个人云端私用** | 私有 GitHub 仓库 + Cloudflare Pages + Cloudflare Access 整站鉴权 | 零服务器（推荐） | [Cloudflare Access 指南](guide/cloudflare-access.md) |
| **私有 L3：自托管高安全** | Ubuntu + Docker 隔离构建 + Caddy + Authelia MFA + 匿名探测熔断 | 自备服务器 | [私有服务器部署笔记](docs/skills/SK-004.md) |

### 个人库如何安全同步开源版升级

HumblePen 严格分离了**引擎层**（`.vitepress/`、`scripts/`、`.agents/`、`deploy/`、`tests/`、`guide/`、`package.json`）与**内容层**（`docs/`、`daily/`、`en/docs/`、`en/daily/`、`.private/`）。当开源版新增采集器、优化搜索或升级主题时，个人库只需按路径从 `upstream` 拉取引擎目录即可无痛升级，**不会触碰或覆盖你的个人笔记**。完整命令见 [升级指南](guide/upgrading.md)。

---

## 附录：常用命令与目录速查

### 常用命令

| 命令 | 用途 |
| --- | --- |
| `npm run init` | 交互式初始化个人知识库（语言、清示例、建 `.private` 模板） |
| `npm run collect` | 按 `.private/sources.json` 多源只读采集昨日问答（支持 `--dry-run` / `--date` / `--type`） |
| `npm run capture -- -q "..." -a "..."` | 即时录入单条问答，或 `--from <文件>` 导入 Markdown / JSON / ChatGPT 导出 |
| `npm run search -- <关键词>` | 终端与 AI 共用的本地全文检索（支持 `--lang` / `--category` / `--needs-review` / `--id` / `--json`） |
| `npm run sync:index` | 根据 `docs/skills/` 与 `en/docs/skills/` 自动生成技能清单（加 `-- --check` 仅校验） |
| `npm run check` | 校验笔记格式、清单一致性、内置脱敏规则与 `.private/redact-rules.json` |
| `npm run check:staged` | 提交前校验 Git 暂存区只含合法、已脱敏的日常笔记改动 |
| `npm run dev` / `npm run build` | 本地预览网站 / 构建静态站 |
| `npm run check:site` | 校验构建产物白名单与严格 CSP（禁止 `unsafe-eval` 与未授权文件） |
| `npm test` / `npm run test:server` | 运行全量 Node 单元测试与构建测试 / 运行服务端更新器测试 |

### 目录结构

```text
.
├── docs/skills/SK-NNN.md        # 中文知识笔记（长期稳定编号，按主题迭代）
├── docs/个人技能记录清单.md       # 中文技能清单（由 npm run sync:index 自动生成）
├── daily/YYYY-MM-DD.md          # 中文每日摘要
├── en/                          # 英文笔记、英文清单与英文每日摘要（结构对称）
├── .agents/skills/              # humblepen-daily（整理）与 humblepen-recall（跨项目只读查询）
├── scripts/                     # 采集器、即时录入、本地检索、清单同步、脱敏与白名单校验
├── .vitepress/                  # 定制化站点主题与无 eval 中文分词搜索
├── deploy/server/               # L3 自托管高安全私有部署编排与熔断更新脚本
├── examples/                    # 虚构问答、采集来源配置与私有脱敏规则示例
├── guide/                       # 完整中英文使用指南
└── .private/                    # 本地私有目录（已 gitignore，存放 sources.json / redact-rules.json / inbox/）
```

[MIT 许可证](LICENSE)
