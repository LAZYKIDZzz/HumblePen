# 私有查阅与部署选择

[English](en/private-server.md)

根据运维投入和安全需求，私有知识库提供三个梯度：

1. **L1 本地私用（零部署）**：直接在本机用 `npm run search`、`npm run dev` 查阅，或用 Obsidian / 编辑器直接打开 `docs/skills/` 下的纯 Markdown 笔记。
2. **L2 零运维云端私有（推荐给大多数个人用户）**：私有 GitHub 仓库 + Cloudflare Pages + Cloudflare Access 整站鉴权。完整步骤见 [Cloudflare Access 零运维私有部署指南](cloudflare-access.md)。
3. **L3 自托管高安全私有服务器**：Ubuntu + Docker 隔离构建 + Caddy + Authelia MFA + Cloudflare Tunnel + 匿名探测熔断回滚。完整步骤见[站内示例笔记](../docs/skills/SK-004.md)。
