# 用 Cloudflare Pages + Cloudflare Access 零运维私有部署

[English](en/cloudflare-access.md)

如果你不想自己维护 Ubuntu 服务器、Docker、SMTP 和 Authelia，但希望把自己的私有知识库放到线上、**只允许本人或指定邮箱登录查阅**，这是最省心的 L2 轻量私有方案。

## 适用边界

- **适合**：个人私用或极小范围分享，希望免费、免服务器维护，由 Cloudflare 边缘节点统一拦截未授权访问。
- **对比**：
  - 只需本机查阅 → 直接运行 `npm run dev` / `npm run preview`，或用 Obsidian 打开 `docs/skills/`（L1）。
  - 需要完全自托管、独立账号密码 + TOTP MFA + 服务器主动匿名探测熔断 → 使用 [私有服务器部署笔记](../docs/skills/SK-004.md)（L3）。

## 部署步骤

1. **创建私有 GitHub 仓库**
   - 将你的 HumblePen 仓库设为 **Private**，并确保 GitHub Pages 保持关闭（不设置 `PAGES_ENABLED=true`）。
2. **连接 Cloudflare Pages**
   - 在 Cloudflare Dashboard → **Workers & Pages → Create → Pages → Connect to Git**，授权并选择你的私有仓库（仅限该仓库最小权限）。
   - 构建配置：
     - **Production branch**：`main`
     - **Build command**：`npm ci && npm test && npm run build && npm run check:site`
     - **Build output directory**：`.vitepress/dist`
     - **环境变量**：`NODE_VERSION=22`、`SITE_BASE=/`
3. **开启整站 Cloudflare Access 鉴权（关键）**
   - 为该站点绑定专用自定义域名（例如 `notes.example.com`），并在 Cloudflare Pages 设置中**启用或收紧对默认 `*.pages.dev` 预览域名的访问控制**（防止未受保护的预览链接泄露正文和搜索索引）。
   - 在 **Zero Trust → Access → Applications → Add an application → Self-hosted** 中保护整个域名（应用路径留空以覆盖 `/` 下的全部路由，包括 `docs/`、`en/`、`hashmap.json` 与 `assets/chunks/@localSearchIndex*.js`）。
   - 添加 Allow 策略：例如仅允许你自己的邮箱（Email / One-time PIN，或接入 GitHub / Google OAuth）。
4. **验收检查**
   - 用无痕浏览器直接请求以下路径，确认全部被重定向到 Cloudflare Access 登录页、无法匿名读取内容：
     - `https://notes.example.com/`
     - `https://notes.example.com/hashmap.json`
     - 一篇具体笔记地址（如 `/docs/skills/SK-001.html`）
     - 搜索索引分片（`/assets/chunks/@localSearchIndexroot.*.js`）
   - 登录后验证中英文全文搜索、深层页面刷新与目录筛选正常。
