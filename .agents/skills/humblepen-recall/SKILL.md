---
name: humblepen-recall
description: Read-only lookup of personal HumblePen technical notes from any coding workspace using local CLI search. 用于在其他项目中只读检索个人 HumblePen 经验笔记。
---

# HumblePen read-only recall

## 简体中文

当用户在任意代码项目中排查问题、查命令、配部署或追问既有经验时，按以下只读步骤检索本机 HumblePen 知识库（路径由用户提供或配置在工作区规则中，记为 `<HUMBLEPEN_ROOT>`）：

1. **先做轻量全文检索。** 运行：
   ```sh
   node <HUMBLEPEN_ROOT>/scripts/search-notes.mjs --json --limit 5 <关键词>
   ```
   必要时附加 `--lang zh|en`、`--category <分类>` 或 `--needs-review`。
2. **仅按需读取命中笔记。** 从返回的候选里挑选最相关的 1–2 篇，使用编号读取完整内容：
   ```sh
   node <HUMBLEPEN_ROOT>/scripts/search-notes.mjs --json --id SK-001
   ```
3. **只读与边界。** 绝不读取 `<HUMBLEPEN_ROOT>/.private/` 下的任何私有文件；在检索过程中绝不修改知识库文件。回答用户时，说明引用的笔记编号与适用条件，若笔记标注了 **待确认** 或与当前环境版本存在差异，明确提醒用户核验。

## English

When helping the user debug an issue, look up a command, or check a deployment pattern from any coding workspace, query their local HumblePen repository (`<HUMBLEPEN_ROOT>`) read-only:

1. **Search first with lean metadata.**
   ```sh
   node <HUMBLEPEN_ROOT>/scripts/search-notes.mjs --json --limit 5 <keywords>
   ```
   Optional filters: `--lang zh|en`, `--category <name>`, or `--needs-review`.
2. **Read only the best 1–2 matches.**
   ```sh
   node <HUMBLEPEN_ROOT>/scripts/search-notes.mjs --json --id SK-001
   ```
3. **Strict read-only boundary.** Never read anything inside `<HUMBLEPEN_ROOT>/.private/`, and never modify the knowledge base during recall. Cite the note ID and its applicability conditions, and call out any **Needs verification** flag or version mismatch.
