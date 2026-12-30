# 游戏陈列馆

[English](README.md) | 简体中文

用 Steam 登录，把自己的游戏库摆成 3D 实体陈列：卡带、光盘、光盘盒三种外观，横排、环形、多米诺三种摆法，带价格、评测、游玩时长和成就，还能生成分享图。

在线地址：<https://steam-gallery.nvimer.org>

**技术栈：** Cloudflare Workers + D1 + Queues + Durable Objects · Solid + three.js（Vite）

## 本地开发

```bash
npm install
printf 'STEAM_API_KEY=你的key\n' > .dev.vars
npm run db:migrate:local
npm run dev          # 先打包前端再起 Worker，打开 http://localhost:8787
npm run dev:web      # 可选：改前端时用 Vite 热更新
npm run typecheck && npm test
```

## 部署

1. 申请 Steam Web API key：<https://steamcommunity.com/dev/apikey>
2. `npx wrangler login`
3. `npx wrangler d1 create game-gallery-db`，把 `database_id` 填进 `wrangler.jsonc`
4. `npx wrangler queues create game-gallery-fill`
5. `npm run db:migrate:remote`
6. `npx wrangler secret put STEAM_API_KEY`（可选：设置 `DEBUG_TOKEN` 开启 `/debug/*`）
7. `npm run deploy`

## 目录

```
src/         Worker：路由、Steam OpenID 登录、Steam 接口、D1、队列补数据、限流
migrations/  D1 表结构
web/         前端（Solid + three.js）
test/        单元测试和接口测试（SQLite 模拟 D1，Steam 全部是假的）
```

## 说明

- 商店数据通过 `IStoreBrowseService/GetItems` 批量获取（无官方文档），出错时退回 `appdetails`。
- 价格只有一个地区（`DEFAULT_CC`，默认 `cn`）。
- 商店数据全站共用；`DELETE /api/me` 会删除用户在本站的全部个人数据。
