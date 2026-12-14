import {
  createSession,
  deleteSession,
  deleteUserData,
  getAchievements,
  getAppInfo,
  getLibrary,
  getLibraryView,
  metacriticPending,
  ownsGame,
  deleteExpiredSessions,
  getUser,
  markFillQueued,
  needsFill,
  saveAchievements,
  saveLibrary,
  sessionUser,
  staleAppids,
  upsertUser,
  type AppInfo,
} from "./db";
import { TTL, type Env, type FillMessage } from "./env";
import { enqueueFill, handleFillMessage } from "./fill";
import { json, numberOr, randomToken, readCookie, sameOrigin, sessionCookie, sha256Hex, sleep } from "./http";
import { ALL_LOCALES, LOCALES, resolveLocale, type LocaleConfig } from "./i18n";
import { buildLoginUrl, checkCallbackParams, verifyWithSteam } from "./openid";
import { limiter } from "./ratelimit";
import {
  fetchAppDetails,
  fetchStoreItems,
  fetchTagList,
  STORE_ITEMS_MAX,
  getOwnedGames,
  getPlayerAchievements,
  getPlayerSummary,
  isAllowedImageUrl,
  SteamHttpError,
  type OwnedGame,
} from "./steam";

export { SteamRateLimiter } from "./ratelimit";

const SESSION = "gg_session";
const NONCE = "gg_login";
const CALLBACK = "/auth/callback";

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    try {
      return await route(req, env, ctx);
    } catch (err) {
      console.error("unhandled", err);
      return json({ error: "internal" }, { status: 500 });
    }
  },

  /**
   * 每 30 分钟：清掉过期的登录会话；挑最旧的价格和评分批量刷新（一次请求 50 个，这里最多 10 次）；
   * 再给 40 个游戏补 Metacritic（商店接口，平均不到每分钟 2 次，离限流很远）
   */
  async scheduled(_ev: ScheduledController, env: Env, _ctx: ExecutionContext) {
    await deleteExpiredSessions(env.DB, Date.now());
    for (const loc of ALL_LOCALES) {
      const { cc, steamLang } = LOCALES[loc];
      const ids = await staleAppids(env.DB, cc, steamLang, 250);
      await enqueueFill(env, ids, cc, "items", steamLang);
    }
    const mc = await metacriticPending(env.DB, 40);
    await enqueueFill(env, mc, env.DEFAULT_CC, "metacritic", env.STORE_LANG);
  },

  async queue(batch: MessageBatch<FillMessage>, env: Env) {
    for (const msg of batch.messages) await handleFillMessage(env, msg);
  },
} satisfies ExportedHandler<Env, FillMessage>;

export async function route(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(req.url);
  const p = url.pathname;
  const m = req.method;

  if (p === "/auth/login" && m === "GET") return login(url);
  if (p === CALLBACK && m === "GET") return callback(req, url, env);
  if (p === "/auth/logout" && m === "POST") return logout(req, env);
  if (p === "/img" && m === "GET") return image(url, ctx);
  if (p === "/debug/probe" && m === "GET") return probe(req, url, env);
  if (p === "/debug/items" && m === "GET") return debugItems(req, url, env);

  if (p.startsWith("/api/")) {
    const steamid = await currentUser(req, env);
    if (!steamid) return json({ error: "login_required" }, { status: 401 });
    if (p === "/api/me" && m === "GET") return me(env, steamid);
    if (p === "/api/me" && m === "DELETE") return deleteMe(req, env, steamid);
    if (p === "/api/sync" && m === "POST") return sync(req, env, steamid, resolveLocale(req, url, env));
    if (p === "/api/library" && m === "GET") return library(env, steamid, ctx, resolveLocale(req, url, env));
    if (p === "/api/achievements" && m === "GET") return achievements(url, env, steamid);
    return json({ error: "not_found" }, { status: 404 });
  }
  return env.ASSETS.fetch(req);
}

// ---------- 登录 ----------

function login(url: URL): Response {
  // 登录 CSRF：随机数同时放进 return_to 和 cookie，回调时两边必须一致
  const nonce = randomToken();
  const loc = buildLoginUrl(url.origin, `${CALLBACK}?n=${nonce}`);
  const h = new Headers({ location: loc });
  h.append("set-cookie", cookie(NONCE, nonce, 600, "/auth"));
  return new Response(null, { status: 302, headers: h });
}

async function callback(req: Request, url: URL, env: Env): Promise<Response> {
  const fail = (why: string) => redirect(`/?login_error=${encodeURIComponent(why)}`, [cookie(NONCE, "", 0, "/auth")]);
  const check = checkCallbackParams(url.searchParams, url.origin + CALLBACK);
  if (!check.ok) return fail(check.reason);

  const nonce = readCookie(req, NONCE);
  let returned: string | null = null;
  try {
    returned = new URL(url.searchParams.get("openid.return_to") ?? "").searchParams.get("n");
  } catch {
    returned = null;
  }
  if (!nonce || !returned || !(await safeEqual(nonce, returned))) return fail("nonce");
  if (!(await verifyWithSteam(check.verifyBody))) return fail("verify");

  let persona: string | null = null;
  let avatar: string | null = null;
  try {
    ({ persona, avatar } = await getPlayerSummary(env.STEAM_API_KEY, check.steamid));
  } catch (err) {
    console.warn("player summary failed", err); // 昵称拿不到不影响登录
  }
  await upsertUser(env.DB, check.steamid, persona, avatar);

  const token = randomToken();
  await createSession(env.DB, await sha256Hex(token), check.steamid);
  return redirect("/", [
    sessionCookie(SESSION, token, TTL.session / 1000),
    cookie(NONCE, "", 0, "/auth"),
  ]);
}

async function logout(req: Request, env: Env): Promise<Response> {
  if (!sameOrigin(req)) return json({ error: "bad_origin" }, { status: 403 });
  const token = readCookie(req, SESSION);
  if (token) await deleteSession(env.DB, await sha256Hex(token));
  return json({ ok: true }, { headers: { "set-cookie": sessionCookie(SESSION, "", 0) } });
}

async function currentUser(req: Request, env: Env): Promise<string | null> {
  const token = readCookie(req, SESSION);
  if (!token || token.length > 100) return null;
  return sessionUser(env.DB, await sha256Hex(token));
}

// ---------- 用户与游戏库 ----------

async function me(env: Env, steamid: string): Promise<Response> {
  const [user, lib] = await Promise.all([getUser(env.DB, steamid), getLibrary(env.DB, steamid)]);
  return json({
    steamid,
    persona: user?.persona ?? null,
    avatar: user?.avatar ? `/img?u=${encodeURIComponent(user.avatar)}` : null,
    library: lib
      ? { visible: lib.visible === 1, game_count: lib.game_count, synced_at: lib.synced_at }
      : null,
  });
}

async function deleteMe(req: Request, env: Env, steamid: string): Promise<Response> {
  if (!sameOrigin(req)) return json({ error: "bad_origin" }, { status: 403 });
  await deleteUserData(env.DB, steamid);
  return json({ ok: true }, { headers: { "set-cookie": sessionCookie(SESSION, "", 0) } });
}

async function sync(req: Request, env: Env, steamid: string, loc: LocaleConfig): Promise<Response> {
  if (!sameOrigin(req)) return json({ error: "bad_origin" }, { status: 403 });
  const lib = await getLibrary(env.DB, steamid);
  const now = Date.now();
  if (lib && now - lib.synced_at < TTL.manualSyncGap) {
    return json(
      { error: "too_soon", retry_after: Math.ceil((lib.synced_at + TTL.manualSyncGap - now) / 1000) },
      { status: 429 },
    );
  }
  let result;
  try {
    result = await getOwnedGames(env.STEAM_API_KEY, steamid);
  } catch (err) {
    console.warn("owned games failed", err);
    return json({ error: "steam_unavailable" }, { status: 502 });
  }
  await saveLibrary(env.DB, steamid, result.visible, result.games);
  const queued = await queueMissing(env, steamid, result.games, now, true, loc);
  return json({ visible: result.visible, game_count: result.games.length, queued_batches: queued });
}

async function library(env: Env, steamid: string, ctx: ExecutionContext, loc: LocaleConfig): Promise<Response> {
  const { cc, steamLang, locale } = loc;
  const { lib, games } = await getLibraryView(env.DB, steamid, cc, steamLang);
  if (!lib) return json({ synced: false, games: [] });
  const now = Date.now();

  let pending = 0;
  const out = games.map((g) => {
    if (g.details_at === null || g.i18n_at === null || (g.ok === 1 && g.is_free !== 1 && g.price_at === null)) pending++;
    return mergeGame(g, g);
  });

  // 缺数据或数据过期：按 (用户, 语言, 地区) 最多每 10 分钟入队一次，切换语言时立即补齐
  if (lib.fill_queued_at === null || now - lib.fill_queued_at > TTL.fillRequeue) {
    const missing = games.filter((g) => {
      const n = needsFill(g, now);
      return n.details || n.reviews;
    });
    if (missing.length) ctx.waitUntil(queueMissing(env, steamid, missing, now, false, loc));
  }

  return json({
    synced: true,
    visible: lib.visible === 1,
    synced_at: lib.synced_at,
    lang: locale,
    cc,
    pending,
    games: out,
  });
}

/** 把用户自己的游戏和全站缓存的商店数据拼起来 */
export function mergeGame(g: OwnedGame, a: AppInfo | undefined) {
  const img = (u: string | null) => (u && isAllowedImageUrl(u) ? `/img?u=${encodeURIComponent(u)}` : null);
  const cdn = `https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${g.appid}`;
  return {
    appid: g.appid,
    name: a?.i18n_name || g.name,
    playtime: g.playtime,
    playtime_2weeks: g.playtime_2weeks ?? 0,
    last_played_at: g.last_played_at,
    // 商店给了带版本号的图片地址就用它，没有再按老规律拼（新游戏的路径带哈希，拼出来会 404，前端会退回）
    cover: img(a?.cover_image ?? `${cdn}/library_600x900.jpg`),
    header: img(a?.header_image ?? `${cdn}/header.jpg`),
    // 光盘印刷面用：不带字的宣传大图 + 透明底的官方 logo（老游戏可能没有，前端会退回）
    hero: img(a?.hero_image ?? `${cdn}/library_hero.jpg`),
    logo: img(`${cdn}/logo.png`),
    loaded: !!a && a.details_at !== null && a.i18n_at !== null,
    delisted: a?.ok === 0,
    is_free: a?.is_free === null || a?.is_free === undefined ? null : a.is_free === 1,
    price:
      a && a.final !== null
        ? {
            currency: a.currency,
            initial: a.initial,
            final: a.final,
            discount: a.discount ?? 0,
            formatted: a.formatted,
          }
        : null,
    metacritic: a?.metacritic ?? null,
    // Metacritic 在后台慢慢补，还没查过时前端别说“没有评分”
    metacritic_pending: !!a && a.ok === 1 && a.metacritic_at === null,
    reviews:
      a && a.reviews_at !== null && a.total
        ? { score: a.score, score_desc: a.score_desc, positive: a.positive, negative: a.negative, total: a.total }
        : null,
    developers: a?.developers ?? null,
    publishers: a?.publishers ?? null,
    genres: a?.genres ?? null,
    release_year: a?.release_year ?? null,
    short_desc: a?.short_desc ?? null,
  };
}

async function queueMissing(env: Env, steamid: string, games: OwnedGame[], now: number, check: boolean, loc: LocaleConfig) {
  let ids = games.map((g) => g.appid);
  if (check) {
    const info = await getAppInfo(env.DB, ids, loc.cc, loc.steamLang);
    ids = ids.filter((id) => {
      const n = needsFill(info.get(id), now);
      return n.details || n.reviews;
    });
  }
  // 先补玩得多的，用户最先看到的就是这些
  const order = new Map(games.map((g) => [g.appid, g.playtime ?? 0]));
  ids.sort((x, y) => (order.get(y) ?? 0) - (order.get(x) ?? 0));
  const n = await enqueueFill(env, ids, loc.cc, "items", loc.steamLang);
  await markFillQueued(env.DB, steamid, loc.steamLang, loc.cc, now);
  return n;
}

async function achievements(url: URL, env: Env, steamid: string): Promise<Response> {
  const appid = Number(url.searchParams.get("appid"));
  if (!Number.isInteger(appid) || appid <= 0) return json({ error: "bad_appid" }, { status: 400 });
  if (!(await ownsGame(env.DB, steamid, appid))) return json({ error: "not_owned" }, { status: 404 });

  const cached = await getAchievements(env.DB, steamid, appid);
  if (cached && Date.now() - cached.updated_at < TTL.achievements) {
    return json({ has_stats: cached.has_stats === 1, unlocked: cached.unlocked, total: cached.total, cached: true });
  }
  try {
    const a = await getPlayerAchievements(env.STEAM_API_KEY, steamid, appid);
    await saveAchievements(env.DB, steamid, appid, a);
    return json({ ...a, cached: false });
  } catch (err) {
    console.warn("achievements failed", err);
    if (cached) return json({ has_stats: cached.has_stats === 1, unlocked: cached.unlocked, total: cached.total, cached: true, stale: true });
    return json({ error: "steam_unavailable" }, { status: 502 });
  }
}

// ---------- 图片代理 ----------

async function image(url: URL, ctx: ExecutionContext): Promise<Response> {
  const target = url.searchParams.get("u") ?? "";
  if (!isAllowedImageUrl(target)) return new Response("bad url", { status: 400 });
  const cache = caches.default;
  const key = new Request(url.toString(), { method: "GET" });
  const hit = await cache.match(key);
  if (hit) return hit;

  const upstream = await fetch(target, { cf: { cacheTtl: 86400 * 7, cacheEverything: true } });
  const type = upstream.headers.get("content-type") ?? "";
  if (!upstream.ok || !type.startsWith("image/")) {
    // 404 也短暂缓存，前端会退回下一张图
    const miss = new Response("not found", { status: 404, headers: { "cache-control": "public, max-age=3600" } });
    ctx.waitUntil(cache.put(key, miss.clone()));
    return miss;
  }
  const res = new Response(upstream.body, {
    headers: {
      "content-type": type,
      "cache-control": "public, max-age=604800, immutable",
      "x-content-type-options": "nosniff",
      // 分享图要把封面画进 canvas，同源已经够了，这里不开放跨域
    },
  });
  ctx.waitUntil(cache.put(key, res.clone()));
  return res;
}

// ---------- 测限流 ----------

/**
 * 部署后手动调用，测商店接口的真实限流：顺序请求 n 次 appdetails，记录每次的状态和耗时。
 * 需要 Authorization: Bearer <DEBUG_TOKEN>。不走令牌桶，会消耗出口 IP 的额度，别在高峰跑。
 */
async function probe(req: Request, url: URL, env: Env): Promise<Response> {
  if (!env.DEBUG_TOKEN) return new Response("not found", { status: 404 });
  const auth = req.headers.get("authorization") ?? "";
  if (!(await safeEqual(auth, `Bearer ${env.DEBUG_TOKEN}`))) return new Response("not found", { status: 404 });

  const n = Math.min(40, Math.max(1, numberOr(url.searchParams.get("n"), 10)));
  const gap = Math.min(10_000, numberOr(url.searchParams.get("gap_ms"), 1000));
  const start = Math.max(1, numberOr(url.searchParams.get("start"), 10));
  const results: { appid: number; status: number | string; ms: number; retry_after?: string | null }[] = [];

  const loc = resolveLocale(req, url, env);
  for (let i = 0; i < n; i++) {
    const appid = start + i * 10; // 10、20、30…是早期 Valve 游戏，存在的居多
    const t = Date.now();
    try {
      const d = await fetchAppDetails(appid, loc.cc, loc.steamLang);
      results.push({ appid, status: d.ok ? 200 : "ok_false", ms: Date.now() - t });
    } catch (err) {
      const e = err instanceof SteamHttpError ? err : null;
      results.push({ appid, status: e ? e.status : String(err), ms: Date.now() - t, retry_after: e?.retryAfter ?? null });
      if (e?.rateLimited) break;
    }
    if (i < n - 1) await sleep(gap);
  }
  const limited = results.find((r) => r.status === 429 || r.status === 403);
  return json({
    n_sent: results.length,
    gap_ms: gap,
    first_limited_at: limited ? results.indexOf(limited) + 1 : null,
    results,
    limiter: await limiter(env).status(),
  });
}

/**
 * 部署后手动调用，看批量接口真实返回了什么：/debug/items?appids=620,440
 * 需要 Authorization: Bearer <DEBUG_TOKEN>。只读，不写数据库
 */
async function debugItems(req: Request, url: URL, env: Env): Promise<Response> {
  if (!env.DEBUG_TOKEN) return new Response("not found", { status: 404 });
  const auth = req.headers.get("authorization") ?? "";
  if (!(await safeEqual(auth, `Bearer ${env.DEBUG_TOKEN}`))) return new Response("not found", { status: 404 });
  const ids = (url.searchParams.get("appids") ?? "620")
    .split(",")
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0)
    .slice(0, STORE_ITEMS_MAX);
  const loc = resolveLocale(req, url, env);
  try {
    const t = Date.now();
    const items = await fetchStoreItems(env.STEAM_API_KEY, ids, loc.cc, loc.steamLang);
    const tags = await fetchTagList(env.STEAM_API_KEY, loc.steamLang);
    const names = new Map(tags.map((x) => [x.tagid, x.name]));
    return json({ ms: Date.now() - t, tag_count: tags.length, items: items.map((it) => ({ ...it, tags: it.tagids.map((id) => names.get(id) ?? id) })) });
  } catch (err) {
    return json({ error: String(err) }, { status: 502 });
  }
}

// ---------- 小工具 ----------

function cookie(name: string, value: string, maxAge: number, path: string): string {
  return `${name}=${encodeURIComponent(value)}; Path=${path}; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

function redirect(to: string, cookies: string[]): Response {
  const h = new Headers({ location: to });
  for (const c of cookies) h.append("set-cookie", c);
  return new Response(null, { status: 302, headers: h });
}

/** 先哈希再比较，长度不同也不提前返回 */
async function safeEqual(a: string, b: string): Promise<boolean> {
  const [x, y] = await Promise.all([sha256Hex(a), sha256Hex(b)]);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0;
}
