# Private access and deployment tiers

[简体中文](../private-server.md)

Choose the private tier that matches how much infrastructure you want to maintain:

1. **L1 Local-only (zero hosting)**: Read locally with `npm run search`, `npm run dev`, or open `docs/skills/` directly in Obsidian or any Markdown editor.
2. **L2 Zero-ops cloud private (recommended for most individuals)**: Private GitHub repo + Cloudflare Pages + Cloudflare Access protecting the entire site. See [Cloudflare Access guide](cloudflare-access.md).
3. **L3 Self-hosted high-security server**: Ubuntu + isolated Docker builds + Caddy + Authelia MFA + Cloudflare Tunnel + fail-closed anonymous probes. See the [private server deployment example](../../en/docs/skills/SK-004.md).
