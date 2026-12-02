# 怎么查询：人查与 AI 跨项目反查

[English](en/recall.md)

知识库积累到几十、几百篇之后，查得到、用得上比写得多更重要。HumblePen 同时支持**人查**与**AI 跨项目反查**，且全部复用同一套中文 unigram/bigram 分词与纯 Markdown 数据。

## 1. 终端速查（`npm run search`）

无需启动浏览器，在仓库根目录直接按关键词、分类、待确认状态或编号检索：

```sh
# 关键词全文检索（支持中英文与命令参数）
npm run search -- 固定文字
npm run search -- --lang en grep

# 只查看尚未闭环、标有「待确认」的笔记
npm run search -- --needs-review

# 按分类筛选或直接阅读某篇笔记全文
npm run search -- --category 命令行
npm run search -- --id SK-001
```

## 2. 网页端浏览与全文搜索

运行 `npm run dev` 或访问已部署的静态站：

- **全文搜索**：按 `⌘K` / `Ctrl+K` 搜索标题、问题、答案正文与命令。
- **百篇规模目录筛选**：首页目录支持即时关键词过滤、主题筛选、「待确认」一键筛出，以及按**最近补充 / 记录顺序 / 最久未复习**排序。
- **纯 Markdown 直读**：因为每篇笔记都是标准普通 Markdown，也可直接用 Obsidian 或编辑器打开 `docs/skills/` 阅读。

## 3. 让 AI 在其他项目里自动翻你的「烂笔头」

在其他业务项目中排查同类问题时，可以让当前使用的 Coding Agent（Codex、Claude Code、Antigravity、Gemini CLI、Pi、Cursor）以只读方式优先检索你的 HumblePen 知识库。

在全局或目标项目的 `AGENTS.md` / `CLAUDE.md` 中添加一段极简规则（将 `/path/to/humblepen` 替换为你的本地知识库路径）：

```markdown
- 排查通用命令行、运维、部署或常见工具问题前，先只读检索本机 HumblePen 笔记库：
  `node /path/to/humblepen/scripts/search-notes.mjs --json --limit 5 <关键词>`
- 仅按需读取命中的 1–2 篇：`node /path/to/humblepen/scripts/search-notes.mjs --json --id <SK-NNN>`
- 严禁读取 `/path/to/humblepen/.private/`，严禁在查询时修改知识库文件。
```

完整 Skill 定义见 [humblepen-recall](../.agents/skills/humblepen-recall/SKILL.md)。
