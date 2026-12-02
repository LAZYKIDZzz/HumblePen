<p align="center">
  <img src=".vitepress/theme/brand/humblepen-icon.svg" width="80" height="80" alt="HumblePen icon">
</p>

<h1 align="center">HumblePen</h1>

<p align="center"><a href="README.md">简体中文</a> · English</p>

<p align="center">Turn ephemeral AI Q&amp;A into a redacted, searchable, plain-Markdown knowledge library usable by both humans and coding agents.</p>

---

## What is HumblePen?

When you debug with AI, read docs, or test shell commands, useful answers get buried inside one-off chats. Days later, you either dig through old threads or ask the same question again.

HumblePen turns that daily work into compounding knowledge:

1. **Living topic notes, not throwaway logs**: Each reusable topic gets a stable ID (`SK-001`, `SK-002`, ...). Follow-ups, edge cases, and corrections update the same note, while daily summaries (`daily/YYYY-MM-DD.md` / `en/daily/YYYY-MM-DD.md`) record what changed each day.
2. **AI does the heavy lifting, you stay in control**: Read-only collectors gather authorized Q&A → AI deduplicates, drafts notes, and syncs indexes → automated redaction & allowlist checks run → changes stay local as a Git diff for your review before pushing.
3. **Queryable by both humans and AI**: Every note is plain Markdown—readable via terminal search (`npm run search`), a static VitePress site, or Obsidian, and recallable read-only by coding agents in your other projects.

```text
Daily AI chats (Codex / Claude Code / Antigravity / Gemini / Pi / WorkBuddy / DeepSeek / manual capture)
        │
        ▼  npm run collect  or  npm run capture
.private/inbox/YYYY-MM-DD.json (local mode 600, git-ignored)
        │
        ▼  AI follows humblepen-daily (searches via npm run search first, then merges or adds SK-NNN.md)
docs/skills/SK-NNN.md + daily/YYYY-MM-DD.md (English Q&A goes into en/)
        │
        ▼  npm run sync:index  →  npm run check (built-in redaction + private blocklist)
Review git diff  →  npm run check:staged  →  git push
        │
        ▼
Human lookup (npm run search / web site / Obsidian) + Cross-project AI recall (humblepen-recall)
```

---

## Step 1: Get started in 5 minutes

### 1. Install and preview locally

Requires **Node.js 22 or newer**. From the repository root:

```sh
npm ci
npm run dev
```

Open the local URL printed in the terminal, switch the language menu to **English**, and try:
- Pressing `⌘K` / `Ctrl+K` and searching **"fixed string"**;
- Using the homepage live keyword filter, topic filter, and sort selector (Recently updated / By note ID / Oldest reviewed);
- Opening **Daily updates** to browse changes by date.

### 2. Run a zero-setup dry run with fictional Q&A

Before connecting real chat histories, test the full organization loop using [examples/sample-qa.en.json](examples/sample-qa.en.json). Open this repo in **any coding agent you use** (Codex, Claude Code, Antigravity, Gemini CLI, Pi, Cursor) and send:

> Follow `.agents/skills/humblepen-daily/SKILL.md` (or `$humblepen-daily` in Codex) with `examples/sample-qa.en.json` for `2026-01-02`. Search existing notes first with `npm run search -- --json`, keep the Q&A language, run `npm run sync:index` and `npm run check`, and leave the changes locally for review.

Inspect `git status` and `git diff` to see how it updates `SK-001`, adds a new note, updates the index, and writes `en/daily/2026-01-02.md`. Reset the trial with `git checkout -- .` when done.

### 3. Initialize your own knowledge library (`npm run init`)

When you are ready to make this repository your own:

```sh
# Interactive setup (recommended): choose language mode, clear starter samples, create .private templates
npm run init

# Or preview / run non-interactively with flags:
npm run init -- --lang both --clear-examples --setup-private --timezone Asia/Shanghai --dry-run
npm run init -- --lang both --clear-examples --setup-private --timezone Asia/Shanghai
```

Options:
- `--lang both|zh|en`: Keep bilingual sections (`both`, default—notes are filed automatically by each Q&A's language), Chinese-only (`zh`), or English-focused (`en`).
- `--clear-examples`: Remove starter `SK-001`–`SK-004` notes and sample daily summaries and re-sync clean empty indexes.
- `--setup-private`: Create mode-`700` `.private/` with mode-`600` git-ignored templates:
  - `.private/sources.json` — authorized AI tool sources and project paths;
  - `.private/redact-rules.json` — personal/workplace redaction blocklist.

---

## Step 2: Recording notes day to day

HumblePen supports two complementary recording paths—use either or both:

### Path A: Multi-source daily collection (recommended default)

If you switch across multiple AI tools during the day, declare your authorized sources once in `.private/sources.json` (see [examples/sources.example.json](examples/sources.example.json), `chmod 600`):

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

Then run one command each day to merge and deduplicate yesterday's Q&A across all enabled tools into `.private/inbox/YYYY-MM-DD.json`:

```sh
# Verify coverage without writing files or printing raw text
npm run collect -- --dry-run

# Collect yesterday's Q&A across all enabled sources
npm run collect

# Backfill a specific finished date or run a single source
npm run collect -- --date 2026-01-02
npm run collect -- --source claude-code

# One-off single-adapter run without a config file
npm run collect -- --type claude-code --project /path/to/your-project --timezone Asia/Shanghai
```

#### Built-in collector adapters

| `--type` | Tool | Default read-only source | Notes |
| --- | --- | --- | --- |
| `codex` | OpenAI Codex | Local `codex app-server` JSON-RPC | Exact match on authorized `projects`, optional `"archived": true` |
| `claude-code` | Claude Code | `~/.claude/projects/<slug>/*.jsonl` | Skips `tool_result` & meta turns, validates `cwd` |
| `antigravity` | Antigravity | `~/.gemini/antigravity/brain/<id>/.system_generated/logs/` | Prefers `transcript_full.jsonl`, strips wrapper metadata |
| `gemini` | Gemini CLI | `~/.gemini/tmp/<hash-or-dir>/chats/*.{json,jsonl}` | Supports both modern JSONL and legacy JSON |
| `pi` | Pi Coding Agent | `~/.pi/agent/sessions/--<path>--/*.jsonl` | Follows the active tree branch, ignores abandoned branches |
| `workbuddy` | WorkBuddy | `~/.workbuddy/projects/<slug>/*.jsonl` | Strips `<system-reminder>` context injections |
| `deepseek-harness` | DeepSeek Harness (`dsh`) | `~/.dsh/sessions/<id>/session*.jsonl` | Reconstructs `text/delta` streams; flags `.jsonl.zstd`-only sessions as `partial` |
| `jsonl` | Any JSONL harness | Custom `dataDir` + dotted field mapping | Integrate new local harnesses without changing code |
| `command` | Any local script | Executed via `execFile` | Print standard `{ status, entries }` JSON to stdout |

> All collectors are read-only and print only counts and status (`complete` / `partial`)—never raw Q&A content. See the [Collection & automation guide](guide/en/automation.md).

### Path B: Instant capture & file import (`npm run capture`)

Save a fresh lesson immediately or import Markdown / exported web chats into `.private/inbox/YYYY-MM-DD.json`:

```sh
# 1) Capture one Q&A immediately (defaults to today, merges and deduplicates safely)
npm run capture -- \
  -q "Why does grep -F treat dots literally?" \
  -a "Because -F enables fixed-string matching instead of regular expressions." \
  --timezone Asia/Shanghai

# 2) Import Markdown (Q:/A: or 问题:/答案:), generic JSON, or ChatGPT conversations.json
npm run capture -- --from /path/to/notes.md --date 2026-01-02 --timezone Asia/Shanghai
npm run capture -- --from /path/to/conversations.json --date 2026-01-02 --timezone Asia/Shanghai
```

### Organize with AI, sync indexes, and verify redaction

Ask any coding agent to organize `.private/inbox/YYYY-MM-DD.json`:

> Follow `.agents/skills/humblepen-daily/SKILL.md` to organize `.private/inbox/2026-01-02.json`: search existing notes with `npm run search -- --json`, merge or create notes, update the daily summary, run `npm run sync:index` and `npm run check`, and leave diffs local for my review.

Then review and sync:

```sh
# 1. Inspect every diff for factual accuracy and semantic redaction
git status --short
git diff

# 2. Stage only the intended note, index, and daily summary paths, then validate staged content
git add -- en/docs/skills/SK-005.md en/docs/skill-index.md en/daily/2026-01-02.md
npm run check:staged

# 3. Commit and push
git commit -m "docs: update knowledge notes"
git push origin HEAD:refs/heads/main
```

#### Add a personal redaction blocklist (recommended)

Built-in checks in [check-content.mjs](scripts/check-content.mjs) block real home directories, keys/tokens, private chat links, non-example emails, internal hostnames, non-documentation IPs, and raw absolute paths.

Add your own workplace or personal terms in `.private/redact-rules.json` (see [examples/redact-rules.example.json](examples/redact-rules.example.json), `chmod 600`):

```json
{
  "forbiddenLiterals": ["YourCompany", "internal-codename"],
  "forbiddenPatterns": ["\\bTICKET-[0-9]{4,}\\b"],
  "allowedPaths": ["/dev/null"]
}
```

Both `npm run check` and `npm run check:staged` load it automatically and report only the file and line number without echoing the matched secret.

> Want this to run every morning? See [Scheduled prompt & local cron](guide/en/scheduled-prompt.md) and [Git sync guide](guide/en/git-sync.md).

---

## Step 3: Querying notes (humans + AI)

### 1. Terminal lookup (`npm run search`)

Search directly from the CLI using the same tokenizer as the website:

```sh
npm run search -- grep line numbers          # Full-text search across titles, Q&A, and commands
npm run search -- --lang zh 固定文字          # Filter by language (zh / en / all)
npm run search -- --category "Command line"  # Filter by topic category
npm run search -- --needs-review             # List unresolved "Needs verification" notes
npm run search -- --id SK-001                # Print the full note by ID
npm run search -- --json --limit 5 grep      # Structured JSON for scripts and coding agents
```

### 2. Web site & plain Markdown

- **Web site (`npm run dev` or deployed site)**: Full-text search (`⌘K` / `Ctrl+K`), live directory filtering, a **Needs verification** filter toggle with counts, and sorting by **Recently updated / By note ID / Oldest reviewed**.
- **Plain Markdown**: Browse `en/docs/skills/` or `docs/skills/` directly in Obsidian or any editor.

### 3. Cross-project read-only AI recall

Add these 3 lines to your global or project-level `AGENTS.md` / `CLAUDE.md` (replace `/path/to/humblepen` with your local path) so coding agents check your verified notes first:

```markdown
- Before solving reusable CLI, ops, or deployment issues, search my local HumblePen notes read-only:
  `node /path/to/humblepen/scripts/search-notes.mjs --json --limit 5 <keywords>`
- Read only 1–2 matching notes by ID:
  `node /path/to/humblepen/scripts/search-notes.mjs --json --id <SK-NNN>`
- Never read `/path/to/humblepen/.private/` and never edit the knowledge base during recall.
```

See the [Query & recall guide](guide/en/recall.md) and [humblepen-recall skill](.agents/skills/humblepen-recall/SKILL.md#english).

---

## Step 4: Publishing and upgrading

### Choose a deployment tier

| Goal | Recommended option | Ops effort | Guide |
| --- | --- | --- | --- |
| **Public library** | GitHub Pages (automated via GitHub Actions) | Zero server | [GitHub Pages example](en/docs/skills/SK-003.md) |
| **Private L1: local only** | `npm run search` / `npm run dev` / Obsidian on `en/docs/` | Zero hosting | [Private access tiers](guide/en/private-server.md) |
| **Private L2: zero-ops cloud** | Private GitHub repo + Cloudflare Pages + Cloudflare Access | Zero server (recommended) | [Cloudflare Access guide](guide/en/cloudflare-access.md) |
| **Private L3: self-hosted** | Ubuntu + isolated Docker builds + Caddy + Authelia MFA + fail-closed probes | Self-managed VPS | [Private server example](en/docs/skills/SK-004.md) |

### Upgrade your personal repo without touching notes

Engine files (`.vitepress/`, `scripts/`, `.agents/`, `deploy/`, `tests/`, `guide/`, `package.json`) stay strictly separated from your personal notes (`docs/`, `daily/`, `en/docs/`, `en/daily/`, `.private/`). Pull future upstream engine upgrades safely by path without merge conflicts—see the [Upgrading guide](guide/en/upgrading.md).

---

## Appendix: Command & directory reference

### Commands

| Command | Purpose |
| --- | --- |
| `npm run init` | Interactive setup (language mode, sample cleanup, `.private/` templates) |
| `npm run collect` | Multi-source read-only collector using `.private/sources.json` (`--dry-run`, `--date`, `--type`) |
| `npm run capture -- -q "..." -a "..."` | Instant capture or `--from <file>` import (Markdown / JSON / ChatGPT export) |
| `npm run search -- <keywords>` | Local full-text search for humans and agents (`--lang`, `--category`, `--needs-review`, `--id`, `--json`) |
| `npm run sync:index` | Deterministically regenerate skill indexes (`-- --check` to verify only) |
| `npm run check` | Validate note metadata, index parity, built-in redaction, and `.private/redact-rules.json` |
| `npm run check:staged` | Verify staged Git changes contain only valid, redacted daily note updates |
| `npm run dev` / `npm run build` | Local dev preview / production static build |
| `npm run check:site` | Validate output allowlist and strict CSP (no `unsafe-eval`, no unauthorized files) |
| `npm test` / `npm run test:server` | Run full Node unit & build tests / run server updater tests |

### Layout

```text
.
├── docs/skills/SK-NNN.md        # Simplified Chinese notes (stable IDs, updated in place)
├── docs/个人技能记录清单.md       # Chinese skill index (generated by npm run sync:index)
├── daily/YYYY-MM-DD.md          # Chinese daily summaries
├── en/                          # English notes, index, and daily summaries
├── .agents/skills/              # humblepen-daily (organize) & humblepen-recall (read-only lookup)
├── scripts/                     # Collectors, capture, search, index sync, redaction & site checks
├── .vitepress/                  # Custom VitePress theme and CSP-safe tokenizer
├── deploy/server/               # L3 self-hosted private deployment stack and fail-closed updater
├── examples/                    # Fictional Q&A, sources.json, and redact-rules.json templates
├── guide/                       # Full bilingual guides
└── .private/                    # Git-ignored local config and snapshots (sources.json / redact-rules.json / inbox/)
```

[MIT license](LICENSE)
