# Zero-ops private deployment with Cloudflare Pages + Cloudflare Access

[简体中文](../cloudflare-access.md)

If you want online access to a private knowledge library without operating a Linux server, Docker stack, SMTP service, or Authelia, this L2 setup protects your entire static site at the edge with minimal maintenance.

## When to choose this tier

- **L1 Local-only**: Run `npm run dev` / `npm run preview` locally, or open `docs/skills/` directly in Obsidian.
- **L2 Zero-ops private (this guide)**: Private GitHub repo + Cloudflare Pages + Cloudflare Access protecting every route, chunk, and search index.
- **L3 Self-hosted high-security**: Use the [private server deployment example](../../en/docs/skills/SK-004.md) when you want full server ownership, independent password + TOTP MFA, and fail-closed anonymous probes.

## Setup steps

1. **Keep the GitHub repository private**
   - Set your HumblePen repository visibility to **Private** and leave GitHub Pages disabled (`PAGES_ENABLED` unset).
2. **Connect Cloudflare Pages**
   - In Cloudflare Dashboard → **Workers & Pages → Create → Pages → Connect to Git**, grant access only to your private repository.
   - Build settings:
     - **Production branch**: `main`
     - **Build command**: `npm ci && npm test && npm run build && npm run check:site`
     - **Build output directory**: `.vitepress/dist`
     - **Environment variables**: `NODE_VERSION=22`, `SITE_BASE=/`
3. **Protect the entire site with Cloudflare Access**
   - Attach a dedicated custom hostname (for example `notes.example.com`) and also restrict or protect preview `*.pages.dev` URLs in Cloudflare Access so preview builds cannot bypass authentication.
   - In **Zero Trust → Access → Applications → Add an application → Self-hosted**, protect the entire hostname (leave the path empty so `/`, `docs/`, `en/`, `hashmap.json`, and `assets/chunks/@localSearchIndex*.js` are all gated).
   - Add an **Allow** policy limited to your own email (One-time PIN or an identity provider such as GitHub/Google).
4. **Verify before adding real notes**
   - In an incognito window, confirm anonymous requests to `/`, `/hashmap.json`, a note HTML page, and `@localSearchIndex*.js` are redirected to Cloudflare Access rather than returning content.
   - Sign in and confirm search, direct note refreshes, and directory filters work as expected.
