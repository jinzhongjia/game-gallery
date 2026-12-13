# 游戏陈列馆（Worker 原型）

用 Steam 登录，把自己的游戏库摆成 3D 实体陈列：卡带、光盘、光盘盒三种外观，横排、环形、多米诺三种摆法，带价格、评测、游玩时长、成就和详情页，能生成分享图。跑在 Cloudflare Workers 付费版上（D1 跟着用付费额度）。

## 目录

```
src/index.ts      路由：登录、/api/*、图片代理、测限流接口、定时任务、队列消费
src/openid.ts     Steam OpenID 2.0 登录和校验
src/steam.ts      Steam 接口的请求和解析
src/db.ts         D1 读写
src/fill.ts       后台补商店数据（走队列）：批量接口为主，appdetails 只补 Metacritic 和兜底
src/ratelimit.ts  全站令牌桶（Durable Object），Web API 和商店接口各一个，分开控制速率
migrations/       D1 表结构
web/              前端：Solid + three.js，Vite 打包到 dist/
  src/gallery/    3D 场景（scene.ts）和贴图绘制（art.ts）
  src/components/ 界面组件：登录页、顶栏、陈列台、说明栏、详情页、分享图
  src/store.ts    界面状态（Solid 信号）
test/             单元测试和接口测试（Node 里用 SQLite 模拟 D1，Steam 全部是假的）
demo/             之前用示例数据做的演示页
```

## 本地跑

```bash
npm install
printf 'STEAM_API_KEY=你的key\n' > .dev.vars
npm run db:migrate:local
npm run dev          # 先打包前端再起 Worker，打开 http://localhost:8787
npm run dev:web      # 可选：另开一个终端，改前端时热更新，打开 Vite 给的地址
npm run typecheck && npm test
```

本地也能真的登录 Steam：登录页会跳回 `http://localhost:8787/auth/callback`。

## 部署（需要你的 Cloudflare 账号和 Steam key）

1. 申请 Steam Web API key：<https://steamcommunity.com/dev/apikey>。要填一个域名，Steam 账号需要有过至少 5 美元消费。
2. 登录 Cloudflare：`npx wrangler login`
3. 建数据库：`npx wrangler d1 create game-gallery-db`，把输出里的 `database_id` 填进 `wrangler.jsonc`（替换 `REPLACE_WITH_YOUR_D1_DATABASE_ID`）。
4. 建队列：`npx wrangler queues create game-gallery-fill`
5. 建表：`npm run db:migrate:remote`
6. 设置机密：
   - `npx wrangler secret put STEAM_API_KEY`
   - 可选：`npx wrangler secret put DEBUG_TOKEN`（随便一串长随机字符，设了才开放两个调试接口）
7. 发布：`npm run deploy`（会先自动打包前端）。默认地址是 `https://game-gallery.<你的子域>.workers.dev`，也可以在 Cloudflare 后台给 Worker 绑自己的域名。

### 上线后看一眼批量接口

```bash
curl -H "Authorization: Bearer <DEBUG_TOKEN>" \
  "https://<你的地址>/debug/items?appids=620,440,1091500"
```

返回批量接口整理好的数据：名字、图片地址、开发商、标签、价格、评测。价格和标签正常，商店数据就都走批量了。批量接口出错时会自动退回 appdetails 一个一个查，日志里会有 `GetItems failed`。

`/debug/probe?n=40&gap_ms=1000` 还在，用来测商店接口（appdetails）的限流，结果用来调 `STORE_MIN_INTERVAL_MS`。现在只有 Metacritic 和兜底走这条路，平时用不到。

## 接口

| 路径 | 说明 |
|---|---|
| `GET /auth/login` | 跳去 Steam 登录，带防 CSRF 的随机数 |
| `GET /auth/callback` | Steam 跳回来：核对随机数、回 Steam 校验签名、建会话 |
| `POST /auth/logout` | 退出（只接受同源请求） |
| `GET /api/me` | 昵称、头像、游戏库概况 |
| `DELETE /api/me` | 删除这个用户在本站的全部数据 |
| `POST /api/sync` | 从 Steam 重新读游戏库，10 分钟内只能一次 |
| `GET /api/library` | 游戏库加上缓存的价格、评测、详情；缺的会放进队列慢慢补，`pending` 是还差几款 |
| `GET /api/achievements?appid=` | 成就进度，缓存 6 小时 |
| `GET /img?u=` | 封面图代理，只放行 Steam 的图片域名，边缘缓存 7 天 |
| `GET /debug/items?appids=` | 看批量接口的返回，需要 `DEBUG_TOKEN` |
| `GET /debug/probe` | 测商店接口的限流，需要 `DEBUG_TOKEN` |

## 存了什么

- 用户：Steam ID、昵称、头像地址。
- 会话：只存令牌的 SHA-256，Cookie 是 HttpOnly + Secure + SameSite=Lax，30 天过期。
- 游戏库：`user_games` 一人一游戏一行（时长、最后游玩时间，时间都是毫秒），`libraries` 只存同步状态。
- 游戏的商店数据、价格、评测：全站共用，不属于个人数据，删除账号时保留。开发商、发行商、类型在 `apps` 上存一份拼好的字符串给读取用，`app_terms` 再按一个名字一行存一份，方便以后筛选。
- 读游戏库是一次 D1 往返：同步状态和「用户游戏 × 商店数据 × 价格 × 评测」的联表查询放在同一个 batch 里。
- 过期会话由定时任务清掉。

## 已知的限制和风险

- **怎么避开限流**：商店数据用 `IStoreBrowseService/GetItems` 批量拿，一次 50 款，带 key 走 Web API，按 key 计额度（每天 10 万次），不吃商店那边按出口 IP 算的严格限流。1000 款游戏的库第一次补数据只要 20 次请求，按 1 秒一次，一两分钟就能补完。Worker 的出口 IP 和别人共用，所以按 IP 限流的 `appdetails` 只留给 Metacritic（定时任务每 30 分钟补 40 款）和批量接口出问题时兜底。两条路各有令牌桶，被限（429）后按 Steam 给的 Retry-After 暂停，没给就 Web API 停 2 分钟、商店接口停 5 分钟。
- **批量接口也没有官方文档**：是 Steam 商店自己的网页在用的接口，字段名照它的 protobuf 定义。改版的话会自动退回 appdetails，网站照常能用，只是变慢。
- **类型来自标签**：批量接口不给官方“类型”，用排在前面的三个用户标签，跳过「单人」「多人」「免费开玩」「第一人称」这类功能标签（中文名字从 `IStoreService/GetTagList` 拿，缓存 7 天）。走兜底路径的游戏还是官方类型。
- **Metacritic 是慢慢补的**：没补到之前详情页显示“还在获取”。
- **中国大陆的访客**：three.js 已经打包进站里，不受影响；字体仍从 Google Fonts 加载。访客在中国大陆时 Google Fonts 打不开，页面退回系统字体，3D 封面上的字会变普通。要照顾这部分访客，就把字体文件放进 `web/public/` 自己托管。
- **价格只有一个地区**：`DEFAULT_CC` 默认 `cn`。按用户所在地区显示价格要多存几份价格，额度会跟着翻倍。
- **没做的**：分享链接（别人打开能看到同一个陈列）和把分享图存进 R2；现在分享图只在浏览器里生成、长按保存。
