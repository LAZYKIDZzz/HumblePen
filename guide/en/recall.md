# Querying notes: human lookup and cross-project AI recall

[简体中文](../recall.md)

Once a library grows past a few dozen notes, retrieval matters more than volume. HumblePen supports both **human lookup** and **read-only AI recall across projects**, sharing the exact same tokenizer and plain Markdown source files.

## 1. Terminal lookup (`npm run search`)

Search directly from the repository root without starting a browser:

```sh
# Full-text search across Chinese, English, and command flags
npm run search -- grep line numbers
npm run search -- --lang zh 固定文字

# List unresolved notes marked with "Needs verification" / "待确认"
npm run search -- --needs-review

# Filter by category or print one full note by ID
npm run search -- --category "Command line"
npm run search -- --id SK-001
```

## 2. Web browsing and full-text search

Run `npm run dev` or open your published site:

- **Full-text search**: Press `⌘K` / `Ctrl+K` to search titles, questions, answers, and commands.
- **Directory controls**: Filter live by title/ID/keyword, toggle **Needs verification** entries, filter by topic, and sort by **Recently updated**, **By note ID**, or **Oldest reviewed**.
- **Plain Markdown**: Open `docs/skills/` or `en/docs/skills/` directly in Obsidian or any editor.

## 3. Let coding agents recall your notes from other projects

Add this read-only snippet to your global or project-level `AGENTS.md` / `CLAUDE.md` (replacing `/path/to/humblepen` with your local library path):

```markdown
- Before troubleshooting reusable CLI, deployment, or tooling issues, search my local HumblePen notes read-only:
  `node /path/to/humblepen/scripts/search-notes.mjs --json --limit 5 <keywords>`
- Read only 1–2 matching notes by ID:
  `node /path/to/humblepen/scripts/search-notes.mjs --json --id <SK-NNN>`
- Never read `/path/to/humblepen/.private/` and never edit notes during recall.
```

See the full read-only skill at [humblepen-recall](../../.agents/skills/humblepen-recall/SKILL.md).
