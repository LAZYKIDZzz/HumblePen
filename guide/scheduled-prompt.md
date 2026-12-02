# 每日定时整理提示词与本机调度

[English](en/scheduled-prompt.md)

把下文中的路径、时区和时间替换为自己的配置。先手动试跑一次采集与整理，核对来源覆盖和实际差异，再设为每日定时任务。

## 方式一：AI 桌面端定时任务提示词（如 Codex Automations）

```text
为本机 HumblePen 项目 /path/to/humblepen 创建一个独立的每日定时任务。
每天 08:00（Asia/Shanghai）运行，在该项目目录执行。

每次按 .agents/skills/humblepen-daily/SKILL.md 执行（Codex 可调用 $humblepen-daily），以 Asia/Shanghai 的昨日为目标日期。每条笔记只用该问答的主要语言。
先运行 npm run collect 读取我在 .private/sources.json 中授权的本地历史（若只采单个项目，也可按 guide/automation.md 传参运行）。若采集失败或部分读取，报告状态并停止写入。
整理可复用的专业问答，优先用 npm run search -- --json 检索已有笔记，再补充同语言笔记或按来源语言归档新条目。
运行 npm run sync:index 同步有变化的清单，更新昨日摘要，再运行 npm run check。
仅生成本地差异，禁止自动暂存、提交和推送。
无有效变化时只汇报状态。报告只包含日期、技能编号、待确认数量和检查结果。
```

## 方式二：通用本机定时调度（不依赖桌面端）

如果你使用 Claude Code、Gemini CLI、Pi 或其他支持非交互运行的 CLI Agent，可以用系统自带的 `cron`（Linux）或 `launchd`（macOS）在每天固定时间先跑 `npm run collect`，再交给你的 CLI Agent 整理本地差异：

```sh
# 示例：每天 08:00 先只读采集昨日问答（Linux crontab）
0 8 * * * cd /path/to/humblepen && npm run collect >> /path/to/humblepen/.private/collect.log 2>&1
```

建议将“采集”与“AI 整理”拆开或在日志中只记录状态输出，始终保持**默认仅生成本地差异、人工审阅后再同步**。私有自动同步的单独配置见 [Git 同步](git-sync.md)。
