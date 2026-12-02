# 问答采集、即时记录与多工具自动化

[English](en/automation.md)

HumblePen 支持两条互补的记录路径：**次日多源自动采集**（日常主路径）与**即时单条录入 / 文件导入**（随手记录路径）。两者都汇聚到权限受限的 `.private/inbox/YYYY-MM-DD.json`，再交由任意主流 AI 编码工具按 `.agents/skills/humblepen-daily/SKILL.md` 完成去重归并、脱敏和校验。

## 1. 用虚构问答手动试跑（无需配置采集器）

先运行 `npm ci`，在任意支持本仓库的 AI 编码会话（Codex、Claude Code、Antigravity / Gemini CLI、Pi、Cursor 等）中发送请求：

> 阅读 `.agents/skills/humblepen-daily/SKILL.md`（Codex 可直接调用 `$humblepen-daily`），使用 `examples/sample-qa.json` 整理 `2026-01-02` 的虚构问答，按问答原语言写笔记，运行 `npm run sync:index` 和 `npm run check`，仅生成本地差异。

预期结果是在已有 `SK-001` 补充按字面匹配的解释，并创建一篇关于统计匹配行的笔记。以相同输入重跑一次，确认差异没有增加。

## 2. 即时记录与手动导入（`npm run capture`）

刚解决一个棘手问题、不想等到第二天自动采集，或想导入网页端对话记录时，可以直接写入当日快照：

```sh
# 即时记录单条问答（默认写入今日快照，并与当日已有记录自动合并去重）
npm run capture -- \
  -q "为什么 grep -F 不把点号当正则？" \
  -a "因为 -F 启用固定字符串模式，按字面匹配。" \
  --timezone Asia/Shanghai

# 从本地 Markdown、通用 JSON 或 ChatGPT conversations.json 导入
npm run capture -- \
  --from /path/to/qa.md \
  --date 2026-01-02 \
  --timezone Asia/Shanghai
```

写入后即可让 AI 依据 `.private/inbox/YYYY-MM-DD.json` 整理当次记录。

## 3. 多源只读采集器（`npm run collect`）

如果你日常混用多个 AI 编程工具，推荐在本地 `.private/sources.json`（不入 Git，权限须设为 `chmod 600`）统一声明授权来源，参考 [sources.example.json](../examples/sources.example.json)：

```sh
install -d -m 700 .private
cp examples/sources.example.json .private/sources.json
chmod 600 .private/sources.json
# 按需修改项目绝对路径并启用你使用的工具，先试跑核对覆盖范围
npm run collect -- --dry-run
npm run collect
```

一次 `npm run collect` 会自动按配置遍历所有已启用的工具，将各来源的昨日问答按时间归并去重写入同一份 `.private/inbox/YYYY-MM-DD.json`。也可以用 CLI 参数临时采单个工具：

```sh
npm run collect -- \
  --type claude-code \
  --project /path/to/source-project \
  --timezone Asia/Shanghai \
  --date 2026-01-02
```

### 支持的采集适配器

| 适配器 `--type` | 对应工具 | 默认只读位置 / 接口 | 授权边界 |
| --- | --- | --- | --- |
| `codex` | OpenAI Codex | 本机 `codex app-server` JSON-RPC | 精确匹配授权 `projects` |
| `claude-code` | Claude Code | `~/.claude/projects/<slug>/*.jsonl` | 目录与 `cwd` 双重校验 |
| `antigravity` | Antigravity | `~/.gemini/antigravity/brain/<id>/.system_generated/logs/` | 优先读 `transcript_full.jsonl`，按 `projects` 过滤（或显式 `allowAllConversations: true`） |
| `gemini` | Gemini CLI | `~/.gemini/tmp/<hash-or-dir>/chats/*.{json,jsonl}` | 校验目录 SHA-256 哈希或 `.project_root` |
| `pi` | Pi Coding Agent | `~/.pi/agent/sessions/--<path>--/*.jsonl` | 校验 `session.cwd`，沿活跃树分支提取 |
| `workbuddy` | WorkBuddy | `~/.workbuddy/projects/<slug>/*.jsonl` | 校验 `cwd`，自动剥离 `<system-reminder>` |
| `deepseek-harness` | DeepSeek Harness (`dsh`) | `~/.dsh/sessions/<id>/session*.jsonl` | 校验 `cwd`；发现仅存 `.jsonl.zstd` 时标为 `partial`（建议配置 `compression: 'none'` 或使用 `command` 适配器） |
| `jsonl` | 任意新 JSONL Harness | 自定义 `dataDir` 与字段映射 | 校验 `cwdField` 或显式 `allowUnscoped: true` |
| `command` | 任意外部只读脚本 | 通过 `execFile` 执行，接收 `HUMBLEPEN_DATE` 与 `HUMBLEPEN_TIMEZONE` | 按标准 `{ status, entries }` JSON 输出 |

原有的 `node scripts/collect-codex.mjs --project /path/to/source-project --timezone Asia/Shanghai` 命令继续保留完全兼容。

## 4. 安全与数据边界

- 采集器均为严格只读，且只在终端汇报状态与条数，**不打印问答正文**。
- 快照以 `600` 权限原子写入 `.private/inbox/YYYY-MM-DD.json`；任一授权来源出现部分读取或未完成轮次时，整体状态记为 `partial`。
- 使用模型整理时，所选片段会由当前所配模型服务处理，输入范围应符合相应数据政策与授权。整理完成后可按需要清理 `.private/inbox/` 中的旧快照。
