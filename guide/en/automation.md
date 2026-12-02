# Q&A collection, instant capture, and multi-tool automation

[简体中文](../automation.md)

HumblePen supports two complementary recording paths: **scheduled multi-source collection** (the daily default) and **instant single-entry capture / file import**. Both write into the owner-only `.private/inbox/YYYY-MM-DD.json` snapshot, which any major AI coding tool can organize via `.agents/skills/humblepen-daily/SKILL.md`.

## 1. Try it with fictional Q&A (no collector setup needed)

Run `npm ci`, then open a chat in any supported AI coding tool (Codex, Claude Code, Antigravity / Gemini CLI, Pi, Cursor) in the HumblePen root:

> Follow `.agents/skills/humblepen-daily/SKILL.md` (or run `$humblepen-daily` in Codex) with `examples/sample-qa.en.json` for `2026-01-02`. Keep the language of each Q&A, run `npm run sync:index` and `npm run check`, and leave the changes locally for review.

Expect an update to `SK-001` explaining literal matching and a new note about counting matching lines. Re-run with the same input and confirm it creates no duplicates.

## 2. Instant capture and manual import (`npm run capture`)

When you just solved a tricky issue and want to record it immediately—or want to import exported web chats—write directly into `.private/inbox/YYYY-MM-DD.json`:

```sh
# Capture one Q&A immediately (defaults to today and merges/deduplicates safely)
npm run capture -- \
  -q "Why does grep -F treat dots literally?" \
  -a "Because -F switches grep to fixed-string mode instead of regular expressions." \
  --timezone Asia/Shanghai

# Import local Markdown, generic JSON, or a ChatGPT conversations.json export
npm run capture -- \
  --from /path/to/qa.md \
  --date 2026-01-02 \
  --timezone Asia/Shanghai
```

## 3. Multi-source read-only collector (`npm run collect`)

If you switch between several AI coding tools during the day, configure authorized sources once in `.private/sources.json` (git-ignored, `chmod 600`) based on [sources.example.json](../../examples/sources.example.json):

```sh
install -d -m 700 .private
cp examples/sources.example.json .private/sources.json
chmod 600 .private/sources.json
# Edit paths and enable your tools, then verify with a dry run
npm run collect -- --dry-run
npm run collect
```

A single `npm run collect` run queries all enabled adapters, merges and deduplicates yesterday's entries chronologically, and writes one `.private/inbox/YYYY-MM-DD.json`. You can also invoke a single adapter via CLI flags:

```sh
npm run collect -- \
  --type claude-code \
  --project /path/to/source-project \
  --timezone Asia/Shanghai \
  --date 2026-01-02
```

### Supported collector adapters

| Adapter `--type` | Tool | Default read-only source | Authorization boundary |
| --- | --- | --- | --- |
| `codex` | OpenAI Codex | Local `codex app-server` JSON-RPC | Exact match against authorized `projects` |
| `claude-code` | Claude Code | `~/.claude/projects/<slug>/*.jsonl` | Project slug + `cwd` verification |
| `antigravity` | Antigravity | `~/.gemini/antigravity/brain/<id>/.system_generated/logs/` | Prefers `transcript_full.jsonl`, filters by `projects` (or explicit `allowAllConversations: true`) |
| `gemini` | Gemini CLI | `~/.gemini/tmp/<hash-or-dir>/chats/*.{json,jsonl}` | Verifies SHA-256 project hash or `.project_root` |
| `pi` | Pi Coding Agent | `~/.pi/agent/sessions/--<path>--/*.jsonl` | Verifies `session.cwd` and follows active tree branch |
| `workbuddy` | WorkBuddy | `~/.workbuddy/projects/<slug>/*.jsonl` | Verifies `cwd` and strips `<system-reminder>` tags |
| `deepseek-harness` | DeepSeek Harness (`dsh`) | `~/.dsh/sessions/<id>/session*.jsonl` | Verifies `cwd`; flags compressed-only `.jsonl.zstd` sessions as `partial` |
| `jsonl` | Any JSONL harness | Custom `dataDir` and dotted field mapping | Verifies `cwdField` or explicit `allowUnscoped: true` |
| `command` | Any local script | Executed via `execFile` with `HUMBLEPEN_DATE` and `HUMBLEPEN_TIMEZONE` | Expects standard `{ status, entries }` JSON on stdout |

The legacy `node scripts/collect-codex.mjs --project /path/to/source-project --timezone Asia/Shanghai` command remains fully supported.

## 4. Safety and data boundaries

- Collectors are read-only and print only status and entry counts—never raw Q&A text.
- Snapshots are written atomically with mode `600` to `.private/inbox/YYYY-MM-DD.json`. Any incomplete turn or partial source marks the merged snapshot `partial`.
- Remove old `.private/inbox/` snapshots once your notes are reviewed and synced.
