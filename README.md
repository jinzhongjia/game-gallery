# Game Gallery

English | [简体中文](README.zh-CN.md)

Sign in with Steam and display your game library as a 3D physical collection — cartridges, discs, or jewel cases, arranged in a row, a ring, or dominoes. Each game shows price, reviews, playtime, and achievements, and you can export a share image.

Live: <https://steam-gallery.nvimer.org>

**Stack:** Cloudflare Workers + D1 + Queues + Durable Objects · Solid + three.js (Vite)

## Development

```bash
npm install
printf 'STEAM_API_KEY=your_key\n' > .dev.vars
npm run db:migrate:local
npm run dev          # builds the frontend, then serves at http://localhost:8787
npm run dev:web      # optional: Vite hot reload for frontend work
npm run typecheck && npm test
```

## Deploy

1. Get a Steam Web API key: <https://steamcommunity.com/dev/apikey>
2. `npx wrangler login`
3. `npx wrangler d1 create game-gallery-db` and put the `database_id` into `wrangler.jsonc`
4. `npx wrangler queues create game-gallery-fill`
5. `npm run db:migrate:remote`
6. `npx wrangler secret put STEAM_API_KEY` (optional: `DEBUG_TOKEN` to enable `/debug/*`)
7. `npm run deploy`

## Layout

```
src/         Worker: routes, Steam OpenID login, Steam API, D1, queue filler, rate limiter
migrations/  D1 schema
web/         Frontend (Solid + three.js)
test/        Unit and API tests (D1 mocked with SQLite, Steam faked)
```

## Notes

- Store data is fetched in batches via `IStoreBrowseService/GetItems` (undocumented); it falls back to `appdetails` if that fails.
- Prices are for a single region (`DEFAULT_CC`, default `cn`).
- Store data is shared site-wide; `DELETE /api/me` removes all of a user's personal data.
