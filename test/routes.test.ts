import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker, { route } from "../src/index";
import { handleFillMessage } from "../src/fill";
import type { Env, FillMessage } from "../src/env";
import { fakeD1 } from "./fake-d1";

const ORIGIN = "https://gallery.example";
const STEAMID = "76561197960287930";

// ---- 假的 Cloudflare 环境 ----

function makeEnv() {
  const sent: FillMessage[] = [];
  let slot = { nextFree: 0, penaltyUntil: 0 };
  const env = {
    ASSETS: { fetch: async () => new Response("<html>asset</html>", { headers: { "content-type": "text/html" } }) },
    DB: fakeD1(),
    FILL_QUEUE: {
      async sendBatch(msgs: { body: FillMessage }[]) {
        sent.push(...msgs.map((m) => m.body));
      },
    },
    RATE_LIMITER: {
      idFromName: () => "id",
      get: () => ({
        reserve: async () => 0,
        penalize: async (ms: number) => {
          slot = { nextFree: Date.now() + ms, penaltyUntil: Date.now() + ms };
        },
        status: async () => ({ ...slot, now: Date.now() }),
      }),
    },
    STEAM_API_KEY: "test-key",
    DEBUG_TOKEN: "debug-secret",
    DEFAULT_CC: "cn",
    STORE_LANG: "schinese",
    APPIDS_PER_MESSAGE: "2",
    STORE_MIN_INTERVAL_MS: "0",
  };
  return { env: env as unknown as Env, sent };
}

function makeCtx() {
  const waits: Promise<unknown>[] = [];
  const ctx = { waitUntil: (p: Promise<unknown>) => waits.push(p), passThroughOnException() {} };
  return { ctx: ctx as unknown as ExecutionContext, settle: () => Promise.all(waits) };
}

// ---- 假的 Steam ----

type Handler = (u: URL, init?: RequestInit) => Response | Promise<Response>;
let steam: Record<string, Handler> = {};
const calls: string[] = [];

const store: Record<number, unknown> = {
  620: {
    success: true,
    data: {
      name: "Portal 2",
      is_free: false,
      header_image: "https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/620/header.jpg",
      developers: ["Valve"],
      genres: [{ description: "动作" }],
      release_date: { date: "2011 年 4 月 18 日" },
      short_description: "传送门续作",
      price_overview: { currency: "CNY", initial: 3700, final: 740, discount_percent: 80, final_formatted: "¥ 7.40" },
    },
  },
  440: { success: true, data: { name: "Team Fortress 2", is_free: true } },
  999: { success: false },
};

// IStoreBrowseService/GetItems 的样子（字段名照 Steam 的 protobuf）
const items: Record<number, Record<string, unknown>> = {
  620: {
    success: 1,
    name: "Portal 2",
    is_free: false,
    assets: {
      asset_url_format: "steam/apps/620/${FILENAME}?t=1745363004",
      header: "header.jpg",
      library_capsule: "library_600x900.jpg",
      library_hero: "library_hero.jpg",
    },
    basic_info: { short_description: "传送门续作", developers: [{ name: "Valve" }], publishers: ["Valve"] },
    release: { steam_release_date: 1303171200 },
    tags: [{ tagid: 21, weight: 50 }, { tagid: 4182, weight: 200 }, { tagid: 19, weight: 100 }, { tagid: 77, weight: 10 }],
    best_purchase_option: { final_price_in_cents: "740", original_price_in_cents: "3700", discount_pct: 80 },
    reviews: { summary_filtered: { review_count: 621, percent_positive: 99, review_score: 9, review_score_label: "好评如潮" } },
  },
  440: { success: 1, name: "Team Fortress 2", is_free: true, reviews: { summary_filtered: { review_count: 0 } } },
  999: { success: 42 },
};

function defaultSteam(): Record<string, Handler> {
  return {
    "api.steampowered.com/IStoreBrowseService/GetItems/v1/": (u) => {
      const input = JSON.parse(u.searchParams.get("input_json")!) as { ids: { appid: number }[] };
      return Response.json({
        response: { store_items: input.ids.map(({ appid }) => ({ item_type: 0, id: appid, appid, ...(items[appid] ?? { success: 42 }) })) },
      });
    },
    "api.steampowered.com/IStoreService/GetTagList/v1/": () =>
      Response.json({ response: { version_hash: "x", tags: [{ tagid: 19, name: "动作" }, { tagid: 21, name: "冒险" }, { tagid: 77, name: "解谜" }, { tagid: 4182, name: "单人" }] } }),
    "steamcommunity.com/openid/login": () => new Response("ns:http://specs.openid.net/auth/2.0\nis_valid:true\n"),
    "api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/": () =>
      Response.json({
        response: { players: [{ steamid: STEAMID, personaname: "金中甲", avatarfull: "https://avatars.steamstatic.com/abc_full.jpg" }] },
      }),
    "api.steampowered.com/IPlayerService/GetOwnedGames/v1/": () =>
      Response.json({
        response: {
          game_count: 3,
          games: [
            { appid: 620, name: "Portal 2", playtime_forever: 1200, playtime_2weeks: 60 },
            { appid: 440, name: "Team Fortress 2", playtime_forever: 9000 },
            { appid: 999, name: "Gone Game", playtime_forever: 5 },
          ],
        },
      }),
    "store.steampowered.com/api/appdetails": (u) => {
      const id = Number(u.searchParams.get("appids"));
      return Response.json({ [id]: store[id] ?? { success: false } });
    },
    "api.steampowered.com/IUserReviewsService/GetAppReviews/v1/": (u) =>
      Response.json({
        response: {
          query_summary: {
            review_score: 9,
            review_score_desc: "好评如潮",
            total_positive: Number(u.searchParams.get("appid")),
            total_negative: 1,
            total_reviews: Number(u.searchParams.get("appid")) + 1,
          },
        },
      }),
    "api.steampowered.com/ISteamUserStats/GetPlayerAchievements/v1/": (u) =>
      u.searchParams.get("appid") === "620"
        ? Response.json({ playerstats: { success: true, achievements: [{ achieved: 1 }, { achieved: 0 }] } })
        : Response.json({ playerstats: { success: false, error: "Requested app has no stats" } }, { status: 400 }),
    "shared.cloudflare.steamstatic.com": () =>
      new Response(new Uint8Array([0xff, 0xd8, 0xff]), { headers: { "content-type": "image/jpeg" } }),
  };
}

beforeEach(() => {
  steam = defaultSteam();
  calls.length = 0;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = new URL(input instanceof Request ? input.url : String(input));
    calls.push(u.host + u.pathname);
    const h = steam[u.host + u.pathname] ?? steam[u.host];
    if (!h) throw new Error(`unexpected fetch ${u}`);
    return h(u, init);
  });
  const mem = new Map<string, Response>();
  vi.stubGlobal("caches", {
    default: {
      match: async (r: Request) => mem.get(r.url)?.clone(),
      put: async (r: Request, res: Response) => void mem.set(r.url, res),
    },
  });
});
afterEach(() => vi.unstubAllGlobals());

// ---- 小工具 ----

function cookiesOf(res: Response): Record<string, string> {
  const out: Record<string, string> = {};
  for (const c of res.headers.getSetCookie()) {
    const [kv] = c.split(";");
    const i = kv!.indexOf("=");
    out[kv!.slice(0, i)] = decodeURIComponent(kv!.slice(i + 1));
  }
  return out;
}

async function call(env: Env, path: string, init: RequestInit & { cookie?: string } = {}) {
  const headers = new Headers(init.headers);
  if (init.cookie) headers.set("cookie", init.cookie);
  const { ctx, settle } = makeCtx();
  const res = await route(new Request(ORIGIN + path, { ...init, headers }), env, ctx);
  await settle();
  return res;
}

async function login(env: Env): Promise<string> {
  const start = await call(env, "/auth/login");
  const nonce = cookiesOf(start)["gg_login"]!;
  const steamUrl = new URL(start.headers.get("location")!);
  const returnTo = steamUrl.searchParams.get("openid.return_to")!;
  const id = `https://steamcommunity.com/openid/id/${STEAMID}`;
  const q = new URLSearchParams({
    "openid.ns": "http://specs.openid.net/auth/2.0",
    "openid.mode": "id_res",
    "openid.op_endpoint": "https://steamcommunity.com/openid/login",
    "openid.claimed_id": id,
    "openid.identity": id,
    "openid.return_to": returnTo,
    "openid.response_nonce": "2026-12-13T00:00:00Z1",
    "openid.assoc_handle": "1",
    "openid.signed": "signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle",
    "openid.sig": "x",
  });
  const cb = await call(env, `/auth/callback?${q}`, { cookie: `gg_login=${nonce}` });
  expect(cb.status).toBe(302);
  expect(cb.headers.get("location")).toBe("/");
  return `gg_session=${cookiesOf(cb)["gg_session"]}`;
}

async function drainQueue(env: Env, sent: FillMessage[]) {
  while (sent.length) {
    const body = sent.shift()!;
    const msg = { body, ack: vi.fn(), retry: vi.fn() };
    await handleFillMessage(env, msg as unknown as Message<FillMessage>);
    expect(msg.ack).toHaveBeenCalled();
  }
}

// ---- 测试 ----

describe("login", () => {
  it("logs in through Steam and stores only the token hash", async () => {
    const { env } = makeEnv();
    const session = await login(env);
    const token = session.split("=")[1]!;
    const db = (env.DB as unknown as { raw: import("node:sqlite").DatabaseSync }).raw;
    const rows = db.prepare("SELECT token_hash FROM sessions").all() as { token_hash: string }[];
    expect(rows).toHaveLength(1);
    expect(rows[0]!.token_hash).not.toBe(token);

    const me = await (await call(env, "/api/me", { cookie: session })).json();
    expect(me).toMatchObject({ steamid: STEAMID, persona: "金中甲", library: null });
    expect(me.avatar).toMatch(/^\/img\?u=/);
  });

  it("rejects a callback whose nonce cookie is missing or different", async () => {
    const { env } = makeEnv();
    const start = await call(env, "/auth/login");
    const returnTo = new URL(start.headers.get("location")!).searchParams.get("openid.return_to")!;
    const id = `https://steamcommunity.com/openid/id/${STEAMID}`;
    const q = new URLSearchParams({
      "openid.ns": "http://specs.openid.net/auth/2.0",
      "openid.mode": "id_res",
      "openid.op_endpoint": "https://steamcommunity.com/openid/login",
      "openid.claimed_id": id,
      "openid.identity": id,
      "openid.return_to": returnTo,
    });
    for (const cookie of [undefined, "gg_login=someone-else"]) {
      const res = await call(env, `/auth/callback?${q}`, { cookie });
      expect(res.headers.get("location")).toBe("/?login_error=nonce");
    }
    expect(calls).not.toContain("steamcommunity.com/openid/login");
  });

  it("rejects an assertion Steam does not confirm", async () => {
    const { env } = makeEnv();
    steam["steamcommunity.com/openid/login"] = () => new Response("is_valid:false\n");
    await expect(login(env)).rejects.toThrow();
  });

  it("requires a session for the api and same-origin for writes", async () => {
    const { env } = makeEnv();
    expect((await call(env, "/api/library")).status).toBe(401);
    const session = await login(env);
    expect((await call(env, "/api/sync", { method: "POST", cookie: session })).status).toBe(403);
    expect(
      (await call(env, "/api/sync", { method: "POST", cookie: session, headers: { origin: "https://evil.example" } })).status,
    ).toBe(403);
  });

  it("logs out", async () => {
    const { env } = makeEnv();
    const session = await login(env);
    const res = await call(env, "/auth/logout", { method: "POST", cookie: session, headers: { origin: ORIGIN } });
    expect(res.status).toBe(200);
    expect((await call(env, "/api/me", { cookie: session })).status).toBe(401);
  });
});

describe("library", () => {
  it("syncs, fills store data through the queue, and merges it", async () => {
    const { env, sent } = makeEnv();
    const session = await login(env);
    const post = { method: "POST", cookie: session, headers: { origin: ORIGIN } };

    const s = await (await call(env, "/api/sync", post)).json();
    expect(s).toMatchObject({ visible: true, game_count: 3, queued_batches: 2 });
    // 玩得最久的先入队
    expect(sent[0]!.appids).toEqual([440, 620]);

    let lib = await (await call(env, "/api/library", { cookie: session })).json();
    expect(lib.pending).toBe(3);

    await drainQueue(env, sent);
    lib = await (await call(env, "/api/library", { cookie: session })).json();
    expect(lib.pending).toBe(0);
    const portal = lib.games.find((g: { appid: number }) => g.appid === 620);
    expect(portal).toMatchObject({
      name: "Portal 2",
      playtime: 1200,
      playtime_2weeks: 60,
      loaded: true,
      price: { final: 740, discount: 80, formatted: "¥ 7.40" },
      reviews: { score_desc: "好评如潮", total: 621 },
      developers: "Valve",
      genres: "动作、冒险、解谜",
      release_year: 2011,
      short_desc: "传送门续作",
    });
    // 商店给的带版本号的地址
    expect(decodeURIComponent(portal.cover)).toContain("620/library_600x900.jpg?t=1745363004");
    expect(decodeURIComponent(portal.hero)).toContain("620/library_hero.jpg?t=1745363004");
    expect(portal.logo).toMatch(/^\/img\?u=.*logo\.png$/);
    expect(lib.games.find((g: { appid: number }) => g.appid === 440)).toMatchObject({ is_free: true, price: null });
    expect(lib.games.find((g: { appid: number }) => g.appid === 999)).toMatchObject({ delisted: true, loaded: true });
    // 数据都新鲜，不再入队；两批游戏只发了两次批量请求，没碰商店接口
    expect(sent).toHaveLength(0);
    expect(calls.filter((c) => c.endsWith("GetItems/v1/"))).toHaveLength(2);
    expect(calls).not.toContain("store.steampowered.com/api/appdetails");
    expect(calls.filter((c) => c.endsWith("GetTagList/v1/"))).toHaveLength(1);
    expect(portal).toMatchObject({ metacritic: null, metacritic_pending: true });

    // 冷却期内再同步
    const again = await call(env, "/api/sync", post);
    expect(again.status).toBe(429);
  });

  it("reports a private library", async () => {
    const { env } = makeEnv();
    steam["api.steampowered.com/IPlayerService/GetOwnedGames/v1/"] = () => Response.json({ response: {} });
    const session = await login(env);
    const s = await (await call(env, "/api/sync", { method: "POST", cookie: session, headers: { origin: ORIGIN } })).json();
    expect(s).toMatchObject({ visible: false, game_count: 0 });
  });

  it("backs off when the Web API rate-limits, honouring Retry-After", async () => {
    const { env, sent } = makeEnv();
    const session = await login(env);
    await call(env, "/api/sync", { method: "POST", cookie: session, headers: { origin: ORIGIN } });
    steam["api.steampowered.com/IStoreBrowseService/GetItems/v1/"] = () =>
      new Response("", { status: 429, headers: { "retry-after": "600" } });
    const msg = { body: sent[0]!, ack: vi.fn(), retry: vi.fn() };
    await handleFillMessage(env, msg as unknown as Message<FillMessage>);
    expect(msg.ack).not.toHaveBeenCalled();
    expect(msg.retry).toHaveBeenCalledWith({ delaySeconds: 600 });
    expect(calls).not.toContain("store.steampowered.com/api/appdetails");
  });

  it("falls back to appdetails when the batch API breaks, and backs off there too", async () => {
    const { env, sent } = makeEnv();
    const session = await login(env);
    await call(env, "/api/sync", { method: "POST", cookie: session, headers: { origin: ORIGIN } });
    steam["api.steampowered.com/IStoreBrowseService/GetItems/v1/"] = () => new Response("", { status: 500 });
    const body = sent.find((b) => b.appids.includes(620))!;
    sent.length = 0;
    const ok = { body, ack: vi.fn(), retry: vi.fn() };
    await handleFillMessage(env, ok as unknown as Message<FillMessage>);
    expect(ok.ack).toHaveBeenCalled();
    const lib = await (await call(env, "/api/library", { cookie: session })).json();
    expect(lib.games.find((g: { appid: number }) => g.appid === 620)).toMatchObject({
      loaded: true,
      genres: "动作",
      price: { formatted: "¥ 7.40" },
      metacritic_pending: false,
    });

    steam["store.steampowered.com/api/appdetails"] = () => new Response("", { status: 429 });
    const db = (env.DB as unknown as { raw: import("node:sqlite").DatabaseSync }).raw;
    db.prepare(`DELETE FROM apps WHERE appid = 620`).run();
    const limited = { body, ack: vi.fn(), retry: vi.fn() };
    await handleFillMessage(env, limited as unknown as Message<FillMessage>);
    expect(limited.retry).toHaveBeenCalledWith({ delaySeconds: 300 });
  });

  it("fills Metacritic slowly from the cron", async () => {
    const { env, sent } = makeEnv();
    const session = await login(env);
    await call(env, "/api/sync", { method: "POST", cookie: session, headers: { origin: ORIGIN } });
    await drainQueue(env, sent);
    store[620] = { success: true, data: { ...(store[620] as { data: object }).data, metacritic: { score: 95 } } };
    const { ctx } = makeCtx();
    await worker.scheduled({} as ScheduledController, env, ctx);
    expect(sent.map((b) => b.kind)).toEqual(["metacritic"]);
    expect(sent[0]!.appids.sort()).toEqual([440, 620]);
    await drainQueue(env, sent);
    const lib = await (await call(env, "/api/library", { cookie: session })).json();
    expect(lib.games.find((g: { appid: number }) => g.appid === 620)).toMatchObject({ metacritic: 95, metacritic_pending: false });
    delete (store[620] as { data: { metacritic?: unknown } }).data.metacritic;
  });

  it("caches achievements and only for owned games", async () => {
    const { env } = makeEnv();
    const session = await login(env);
    await call(env, "/api/sync", { method: "POST", cookie: session, headers: { origin: ORIGIN } });
    const a = await (await call(env, "/api/achievements?appid=620", { cookie: session })).json();
    expect(a).toMatchObject({ has_stats: true, unlocked: 1, total: 2, cached: false });
    const b = await (await call(env, "/api/achievements?appid=620", { cookie: session })).json();
    expect(b.cached).toBe(true);
    const none = await (await call(env, "/api/achievements?appid=440", { cookie: session })).json();
    expect(none).toMatchObject({ has_stats: false });
    expect((await call(env, "/api/achievements?appid=12345", { cookie: session })).status).toBe(404);
  });

  it("drops games that left the library on resync and keeps terms in order", async () => {
    const { env, sent } = makeEnv();
    const session = await login(env);
    const post = { method: "POST", cookie: session, headers: { origin: ORIGIN } };
    await call(env, "/api/sync", post);
    await drainQueue(env, sent);
    const db = (env.DB as unknown as { raw: import("node:sqlite").DatabaseSync }).raw;
    expect(db.prepare(`SELECT name, pos FROM app_terms WHERE appid = 620 AND kind = 'genre' ORDER BY pos`).all())
      .toEqual([{ name: "动作", pos: 1 }, { name: "冒险", pos: 2 }, { name: "解谜", pos: 3 }]);

    steam["api.steampowered.com/IPlayerService/GetOwnedGames/v1/"] = () =>
      Response.json({ response: { game_count: 1, games: [{ appid: 620, name: "Portal 2", playtime_forever: 1300 }] } });
    db.prepare(`UPDATE libraries SET synced_at = 0`).run();
    const s = await (await call(env, "/api/sync", post)).json();
    expect(s).toMatchObject({ visible: true, game_count: 1 });
    expect(db.prepare(`SELECT appid, playtime, playtime_2weeks FROM user_games`).all())
      .toEqual([{ appid: 620, playtime: 1300, playtime_2weeks: 0 }]);
    const lib = await (await call(env, "/api/library", { cookie: session })).json();
    expect(lib.games.map((g: { appid: number }) => g.appid)).toEqual([620]);
    expect(lib.games[0]).toMatchObject({ developers: "Valve", genres: "动作、冒险、解谜" });
  });

  it("deletes everything about the user", async () => {
    const { env } = makeEnv();
    const session = await login(env);
    await call(env, "/api/sync", { method: "POST", cookie: session, headers: { origin: ORIGIN } });
    const res = await call(env, "/api/me", { method: "DELETE", cookie: session, headers: { origin: ORIGIN } });
    expect(res.status).toBe(200);
    const db = (env.DB as unknown as { raw: import("node:sqlite").DatabaseSync }).raw;
    for (const t of ["users", "sessions", "libraries", "library_fills", "user_games", "achievements"]) {
      expect((db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n).toBe(0);
    }
  });

  it("supports switching between zh and en with separate localized metadata and regional prices", async () => {
    const { env, sent } = makeEnv();
    // 让假 Steam 按 language/country_code 返回对应语言的标题、简介、标签、评测等级和价格
    steam["api.steampowered.com/IStoreBrowseService/GetItems/v1/"] = (u) => {
      const input = JSON.parse(u.searchParams.get("input_json")!) as {
        ids: { appid: number }[];
        context: { language: string; country_code: string };
      };
      const isEn = input.context.language === "english";
      return Response.json({
        response: {
          store_items: input.ids.map(({ appid }) => {
            if (appid === 620 && isEn) {
              return {
                item_type: 0,
                id: 620,
                appid: 620,
                ...items[620],
                name: "Portal 2",
                basic_info: { short_description: "Portal sequel", developers: [{ name: "Valve" }], publishers: ["Valve"] },
                best_purchase_option: { final_price_in_cents: "199", original_price_in_cents: "999", discount_pct: 80 },
                reviews: { summary_filtered: { review_count: 621, percent_positive: 99, review_score: 9, review_score_label: "Overwhelmingly Positive" } },
              };
            }
            return { item_type: 0, id: appid, appid, ...(items[appid] ?? { success: 42 }) };
          }),
        },
      });
    };
    steam["api.steampowered.com/IStoreService/GetTagList/v1/"] = (u) => {
      const isEn = u.searchParams.get("language") === "english";
      return Response.json({
        response: {
          version_hash: "x",
          tags: isEn
            ? [{ tagid: 19, name: "Action" }, { tagid: 21, name: "Adventure" }, { tagid: 77, name: "Puzzle" }, { tagid: 4182, name: "Singleplayer" }]
            : [{ tagid: 19, name: "动作" }, { tagid: 21, name: "冒险" }, { tagid: 77, name: "解谜" }, { tagid: 4182, name: "单人" }],
        },
      });
    };

    const session = await login(env);
    await call(env, "/api/sync?lang=zh", { method: "POST", cookie: session, headers: { origin: ORIGIN } });
    await drainQueue(env, sent);

    const zhLib = await (await call(env, "/api/library?lang=zh", { cookie: session })).json();
    expect(zhLib).toMatchObject({ lang: "zh", cc: "cn", pending: 0 });
    expect(zhLib.games.find((g: { appid: number }) => g.appid === 620)).toMatchObject({
      genres: "动作、冒险、解谜",
      short_desc: "传送门续作",
      price: { currency: "CNY", final: 740, formatted: "¥ 7.40" },
      reviews: { score_desc: "好评如潮" },
    });

    // 切到英文：不受中文入队节流阻塞，立刻入队英文 + 美区价格
    let enLib = await (await call(env, "/api/library?lang=en", { cookie: session })).json();
    expect(enLib).toMatchObject({ lang: "en", cc: "us", pending: 3 });
    expect(sent.length).toBeGreaterThan(0);
    expect(sent[0]).toMatchObject({ cc: "us", lang: "english" });
    await drainQueue(env, sent);

    enLib = await (await call(env, "/api/library?lang=en", { cookie: session })).json();
    expect(enLib).toMatchObject({ lang: "en", cc: "us", pending: 0 });
    expect(enLib.games.find((g: { appid: number }) => g.appid === 620)).toMatchObject({
      loaded: true,
      genres: "Action, Adventure, Puzzle",
      short_desc: "Portal sequel",
      price: { currency: "USD", final: 199, formatted: "$ 1.99" },
      reviews: { score_desc: "Overwhelmingly Positive" },
    });

    // 切回中文：中文缓存未被英文覆盖
    const zhAgain = await (await call(env, "/api/library?lang=zh", { cookie: session })).json();
    expect(zhAgain).toMatchObject({ lang: "zh", cc: "cn", pending: 0 });
    expect(zhAgain.games.find((g: { appid: number }) => g.appid === 620)).toMatchObject({
      genres: "动作、冒险、解谜",
      short_desc: "传送门续作",
      price: { currency: "CNY", final: 740, formatted: "¥ 7.40" },
      reviews: { score_desc: "好评如潮" },
    });

    // 不带 ?lang 时支持 Accept-Language
    const viaHeader = await (await call(env, "/api/library", { cookie: session, headers: { "accept-language": "en-US,en;q=0.9" } })).json();
    expect(viaHeader).toMatchObject({ lang: "en", cc: "us", pending: 0 });
  });
});

describe("image proxy", () => {
  it("serves Steam images and refuses other hosts", async () => {
    const { env } = makeEnv();
    const ok = await call(env, `/img?u=${encodeURIComponent("https://shared.cloudflare.steamstatic.com/a/header.jpg")}`);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toBe("image/jpeg");
    const bad = await call(env, `/img?u=${encodeURIComponent("https://evil.example/a.jpg")}`);
    expect(bad.status).toBe(400);
  });

  it("does not pass on non-image responses", async () => {
    const { env } = makeEnv();
    steam["shared.cloudflare.steamstatic.com"] = () => new Response("<html>", { headers: { "content-type": "text/html" } });
    const res = await call(env, `/img?u=${encodeURIComponent("https://shared.cloudflare.steamstatic.com/x.jpg")}`);
    expect(res.status).toBe(404);
  });
});

describe("debug probe", () => {
  it("hides itself without the token", async () => {
    const { env } = makeEnv();
    expect((await call(env, "/debug/probe")).status).toBe(404);
    expect((await call(env, "/debug/probe", { headers: { authorization: "Bearer wrong" } })).status).toBe(404);
  });

  it("shows what the batch API returns", async () => {
    const { env } = makeEnv();
    expect((await call(env, "/debug/items?appids=620")).status).toBe(404);
    const body = await (await call(env, "/debug/items?appids=620,999", { headers: { authorization: "Bearer debug-secret" } })).json();
    expect(body.items[0]).toMatchObject({ appid: 620, tags: ["单人", "动作", "冒险", "解谜"], price: { final: 740 } });
    expect(body.items[1]).toMatchObject({ appid: 999, ok: false });
  });

  it("stops at the first rate-limit reply", async () => {
    const { env } = makeEnv();
    let n = 0;
    steam["store.steampowered.com/api/appdetails"] = (u) =>
      ++n >= 3
        ? new Response("", { status: 429, headers: { "retry-after": "60" } })
        : Response.json({ [u.searchParams.get("appids")!]: { success: true, data: { name: "x" } } });
    const res = await call(env, "/debug/probe?n=10&gap_ms=0", { headers: { authorization: "Bearer debug-secret" } });
    const body = await res.json();
    expect(body).toMatchObject({ n_sent: 3, first_limited_at: 3 });
    expect(body.results[2]).toMatchObject({ status: 429, retry_after: "60" });
  });
});

describe("worker entry", () => {
  it("serves static assets for other paths and runs the cron", async () => {
    const { env, sent } = makeEnv();
    const { ctx } = makeCtx();
    const res = await worker.fetch(new Request(ORIGIN + "/"), env, ctx);
    expect(await res.text()).toContain("asset");
    const db = (env.DB as unknown as { raw: import("node:sqlite").DatabaseSync }).raw;
    db.prepare(`INSERT INTO sessions VALUES ('old', ?1, 1), ('live', ?1, ?2)`).run(STEAMID, Date.now() + 60_000);
    await worker.scheduled({} as ScheduledController, env, ctx);
    expect(sent).toHaveLength(0);
    expect(db.prepare(`SELECT token_hash FROM sessions`).all()).toEqual([{ token_hash: "live" }]);
  });
});
