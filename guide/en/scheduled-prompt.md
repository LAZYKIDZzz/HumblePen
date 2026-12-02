# Daily scheduled prompt and local automation

[简体中文](../scheduled-prompt.md)

Replace the example paths, time zone, and time. Run collection and note organization manually first to verify source coverage and diffs before scheduling it daily.

## Option 1: Desktop Agent scheduled task prompt (e.g. Codex Automations)

```text
Create a standalone daily scheduled task for the local HumblePen project at /path/to/humblepen.
Run it daily at 08:00 in Asia/Shanghai, from the project directory.

Follow .agents/skills/humblepen-daily/SKILL.md (or $humblepen-daily in Codex) for yesterday in Asia/Shanghai. Write each note in the main language of its Q&A.
Run npm run collect using the authorized sources configured in .private/sources.json (or pass explicit adapter flags per guide/en/automation.md).
If collection fails or returns partial results, report the status and stop before writing.
Keep reusable technical Q&A. Search existing notes first with npm run search -- --json, then update a note in the same language or file a new entry in the source language.
Run npm run sync:index, update the affected daily summaries, and run npm run check.
Leave changes locally for review. Do not stage, commit, or push.
If there are no material changes, report the status. Include only the date, note IDs, the number of unresolved items, and check results.
```

## Option 2: Tool-agnostic local scheduler (`cron` / macOS `launchd`)

If you use Claude Code, Gemini CLI, Pi, or another headless CLI agent, run `npm run collect` on a local schedule and trigger your preferred agent against `.private/inbox/YYYY-MM-DD.json`:

```sh
# Example: collect yesterday's Q&A every morning at 08:00 (crontab)
0 8 * * * cd /path/to/humblepen && npm run collect >> /path/to/humblepen/.private/collect.log 2>&1
```

Keep changes local by default so you can review diffs before syncing. See [Git sync](git-sync.md) for private automatic sync rules.
