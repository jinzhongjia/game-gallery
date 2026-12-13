# 游戏陈列馆（Worker 原型）

用 Steam 登录，把自己的游戏库摆成 3D 实体陈列：卡带、光盘、光盘盒三种外观，横排、环形、多米诺三种摆法，带价格、评测、游玩时长、成就和详情页，能生成分享图。全部跑在 Cloudflare 免费版上。

## 目录

```
src/index.ts      路由：登录、/api/*、图片代理、测限流接口、定时任务、队列消费
src/openid.ts     Steam OpenID 2.0 登录和校验
src/steam.ts      Steam 接口的请求和解析
src/db.ts         D1 读写
src/fill.ts       后台补价格、评测、详情（走队列）
src/ratelimit.ts  全站共用的令牌桶（Durable Object），控制打 Steam 商店的速率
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
   - 可选：`npx wrangler secret put DEBUG_TOKEN`（随便一串长随机字符，设了才开放测限流接口）
7. 发布：`npm run deploy`（会先自动打包前端）。默认地址是 `https://game-gallery.<你的子域>.workers.dev`，也可以在 Cloudflare 后台给 Worker 绑自己的域名。

### 上线后先测一下 Steam 商店的限流

```bash
curl -H "Authorization: Bearer <DEBUG_TOKEN>" \
  "https://<你的地址>/debug/probe?n=40&gap_ms=1000"
```

它会按顺序请求最多 40 次商店接口，返回每次的状态码、耗时和第一次被限流是第几次。根据结果调 `wrangler.jsonc` 里的 `STORE_MIN_INTERVAL_MS`（默认 1500 毫秒一次）。别在有用户的时候跑，它会占用同一个出口 IP 的额度。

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
| `GET /debug/probe` | 测限流，需要 `DEBUG_TOKEN` |

## 存了什么

- 用户：Steam ID、昵称、头像地址。
- 会话：只存令牌的 SHA-256，Cookie 是 HttpOnly + Secure + SameSite=Lax，30 天过期。
- 游戏库：每个用户一行 JSON（省 D1 的写入额度）。
- 游戏的商店数据、价格、评测：全站共用，不属于个人数据，删除账号时保留。

## 已知的限制和风险

- **商店接口没有官方文档**：`appdetails` 大约每个 IP 每 5 分钟 200 次。Worker 的出口 IP 和别人共用，可能比这更早被限，所以上线后先用 `/debug/probe` 测。被限（429/403）后会整体暂停 5 分钟再继续。
- **大库第一次补数据很慢**：每款游戏要 2 次请求，按 1.5 秒一次算，1000 款要 50 分钟左右。前端会边补边显示，没补到的先用生成的封面和“读取中”。玩得多的先补。
- **免费版每次调用只有 10 毫秒 CPU**：几千款游戏的库在 `/api/library` 里解析和拼数据可能超时。遇到了再考虑分页或者换付费版（5 美元一个月，CPU 30 秒）。
- **免费版额度**：队列每天 1 万次操作（每条消息约 3 次，每条 12 款游戏），D1 每天 10 万行写入。用户多了要盯一下。
- **中国大陆的访客**：three.js 已经打包进站里，不受影响；字体仍从 Google Fonts 加载。访客在中国大陆时 Google Fonts 打不开，页面退回系统字体，3D 封面上的字会变普通。要照顾这部分访客，就把字体文件放进 `web/public/` 自己托管。
- **价格只有一个地区**：`DEFAULT_CC` 默认 `cn`。按用户所在地区显示价格要多存几份价格，额度会跟着翻倍。
- **没做的**：分享链接（别人打开能看到同一个陈列）和把分享图存进 R2；现在分享图只在浏览器里生成、长按保存。
