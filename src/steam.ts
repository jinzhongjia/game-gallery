// Steam Web API（要 key）和商店接口（无文档、无 key）的请求与解析
export interface OwnedGame {
  appid: number;
  name: string;
  playtime: number | null; // 分钟；用户把总时长设为私密时为 null
  playtime_2weeks: number; // 分钟，最近两周
  last_played_at: number | null; // 毫秒；Steam 给的是 unix 秒，这里换算好
  icon: string | null;
}

export interface OwnedGamesResult {
  visible: boolean;
  games: OwnedGame[];
}

/** 解析 GetOwnedGames。库不公开时 Steam 返回 {"response":{}} */
export function parseOwnedGames(json: unknown): OwnedGamesResult {
  const resp = (json as { response?: { games?: unknown[]; game_count?: number } })?.response;
  if (!resp || !Array.isArray(resp.games)) return { visible: false, games: [] };
  const games: OwnedGame[] = [];
  for (const g of resp.games as Record<string, unknown>[]) {
    const appid = Number(g.appid);
    if (!Number.isInteger(appid) || appid <= 0) continue;
    games.push({
      appid,
      name: typeof g.name === "string" ? g.name : String(appid),
      playtime: typeof g.playtime_forever === "number" ? g.playtime_forever : null,
      playtime_2weeks: typeof g.playtime_2weeks === "number" ? g.playtime_2weeks : 0,
      last_played_at: typeof g.rtime_last_played === "number" && g.rtime_last_played > 0 ? g.rtime_last_played * 1000 : null,
      icon: typeof g.img_icon_url === "string" && g.img_icon_url ? g.img_icon_url : null,
    });
  }
  return { visible: true, games };
}

export async function getOwnedGames(key: string, steamid: string): Promise<OwnedGamesResult> {
  const u = new URL("https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/");
  u.search = new URLSearchParams({
    key,
    steamid,
    include_appinfo: "1",
    include_played_free_games: "1",
    format: "json",
  }).toString();
  const res = await fetch(u);
  if (!res.ok) throw new SteamHttpError("GetOwnedGames", res.status);
  return parseOwnedGames(await res.json());
}

export interface PlayerSummary {
  persona: string | null;
  avatar: string | null;
}

export function parsePlayerSummary(json: unknown): PlayerSummary {
  const p = (json as { response?: { players?: Record<string, unknown>[] } })?.response?.players?.[0];
  return {
    persona: typeof p?.personaname === "string" ? p.personaname : null,
    avatar: typeof p?.avatarfull === "string" ? p.avatarfull : null,
  };
}

export async function getPlayerSummary(key: string, steamid: string): Promise<PlayerSummary> {
  const u = new URL("https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/");
  u.search = new URLSearchParams({ key, steamids: steamid, format: "json" }).toString();
  const res = await fetch(u);
  if (!res.ok) throw new SteamHttpError("GetPlayerSummaries", res.status);
  return parsePlayerSummary(await res.json());
}

export interface AppDetails {
  ok: boolean;
  name: string | null;
  header_image: string | null;
  metacritic: number | null;
  is_free: boolean | null;
  developers: string[] | null;
  publishers: string[] | null;
  genres: string[] | null;
  release_year: number | null;
  short_desc: string | null;
  price: {
    currency: string;
    initial: number;
    final: number;
    discount: number;
    formatted: string;
  } | null;
}

/** 解析 appdetails。下架游戏返回 HTTP 200 加 success:false */
export function parseAppDetails(json: unknown, appid: number): AppDetails {
  const entry = (json as Record<string, { success?: boolean; data?: Record<string, unknown> }>)?.[String(appid)];
  if (!entry || entry.success !== true || !entry.data) {
    return {
      ok: false, name: null, header_image: null, metacritic: null, is_free: null,
      developers: null, publishers: null, genres: null, release_year: null, short_desc: null, price: null,
    };
  }
  const d = entry.data;
  const po = d.price_overview as Record<string, unknown> | undefined;
  const mc = d.metacritic as { score?: unknown } | undefined;
  return {
    ok: true,
    name: typeof d.name === "string" ? d.name : null,
    header_image: typeof d.header_image === "string" ? d.header_image : null,
    metacritic: typeof mc?.score === "number" ? mc.score : null,
    is_free: typeof d.is_free === "boolean" ? d.is_free : null,
    developers: names(d.developers),
    publishers: names(d.publishers),
    genres: names(Array.isArray(d.genres) ? (d.genres as { description?: unknown }[]).map((x) => x?.description) : null),
    release_year: releaseYear((d.release_date as { date?: unknown } | undefined)?.date),
    short_desc: typeof d.short_description === "string" ? plainText(d.short_description).slice(0, 600) || null : null,
    price:
      po && typeof po.final === "number"
        ? {
            currency: String(po.currency ?? ""),
            initial: Number(po.initial ?? po.final),
            final: po.final,
            discount: Number(po.discount_percent ?? 0),
            formatted: String(po.final_formatted ?? ""),
          }
        : null,
  };
}

/** 商店给的名字数组：去空、去重，最多留 8 个 */
function names(v: unknown): string[] | null {
  if (!Array.isArray(v)) return null;
  const out = [...new Set(v.filter((x): x is string => typeof x === "string" && x.trim() !== "").map((x) => x.trim()))];
  return out.length ? out.slice(0, 8) : null;
}

/** 商店的发行日期是本地化字符串（"2018 年 10 月 17 日"、"17 Oct, 2018"、"即将推出"），只取四位年份 */
export function releaseYear(v: unknown): number | null {
  if (typeof v !== "string") return null;
  const m = /(19[7-9]\d|20\d\d)/.exec(v);
  return m ? Number(m[1]) : null;
}

/** short_description 偶尔带 HTML 标签和实体，存成纯文本 */
export function plainText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

export async function fetchAppDetails(appid: number, cc: string, lang: string): Promise<AppDetails> {
  const u = new URL("https://store.steampowered.com/api/appdetails");
  u.search = new URLSearchParams({ appids: String(appid), cc, l: lang }).toString();
  const res = await fetch(u);
  if (!res.ok) throw new SteamHttpError("appdetails", res.status, res.headers.get("retry-after"));
  return parseAppDetails(await res.json(), appid);
}

export interface ReviewSummary {
  score: number | null;
  score_desc: string | null;
  positive: number;
  negative: number;
  total: number;
}

/** 解析 IUserReviewsService/GetAppReviews 的 query_summary（兼容外层有无 response 包一层） */
export function parseReviewSummary(json: unknown): ReviewSummary | null {
  const root = json as { response?: { query_summary?: Record<string, unknown> }; query_summary?: Record<string, unknown> };
  const q = root?.response?.query_summary ?? root?.query_summary;
  if (!q) return null;
  return {
    score: typeof q.review_score === "number" ? q.review_score : null,
    score_desc: typeof q.review_score_desc === "string" ? q.review_score_desc : null,
    positive: Number(q.total_positive ?? 0),
    negative: Number(q.total_negative ?? 0),
    total: Number(q.total_reviews ?? 0),
  };
}

export async function fetchReviewSummary(appid: number, lang: string): Promise<ReviewSummary | null> {
  const u = new URL("https://api.steampowered.com/IUserReviewsService/GetAppReviews/v1/");
  u.search = new URLSearchParams({
    appid: String(appid),
    num_per_page: "0",
    "languages[0]": "all",
    display_language: lang,
  }).toString();
  const res = await fetch(u);
  if (!res.ok) throw new SteamHttpError("GetAppReviews", res.status, res.headers.get("retry-after"), false);
  return parseReviewSummary(await res.json());
}

export interface AchievementProgress {
  has_stats: boolean;
  unlocked: number | null;
  total: number | null;
}

/** 解析 GetPlayerAchievements。没有成就的游戏 Steam 返回 HTTP 400 加 success:false */
export function parsePlayerAchievements(json: unknown): AchievementProgress {
  const ps = (json as { playerstats?: { success?: boolean; achievements?: { achieved?: unknown }[] } })?.playerstats;
  if (!ps || ps.success !== true || !Array.isArray(ps.achievements) || ps.achievements.length === 0) {
    return { has_stats: false, unlocked: null, total: null };
  }
  const total = ps.achievements.length;
  const unlocked = ps.achievements.filter((a) => Number(a?.achieved) === 1).length;
  return { has_stats: true, unlocked, total };
}

export async function getPlayerAchievements(key: string, steamid: string, appid: number): Promise<AchievementProgress> {
  const u = new URL("https://api.steampowered.com/ISteamUserStats/GetPlayerAchievements/v1/");
  u.search = new URLSearchParams({ key, steamid, appid: String(appid), format: "json" }).toString();
  const res = await fetch(u);
  // 400 = 这款游戏没有成就统计；403 = 玩家资料不公开。都当成“没有成就数据”
  if (res.status === 400 || res.status === 403) return { has_stats: false, unlocked: null, total: null };
  if (!res.ok) throw new SteamHttpError("GetPlayerAchievements", res.status);
  return parsePlayerAchievements(await res.json());
}

export class SteamHttpError extends Error {
  /** forbiddenIsLimit：商店接口被限流时回 403；Web API 回 403 多半是 key 不对，不算限流 */
  constructor(
    public endpoint: string,
    public status: number,
    public retryAfter: string | null = null,
    private forbiddenIsLimit = true,
  ) {
    super(`${endpoint} HTTP ${status}`);
  }
  get rateLimited(): boolean {
    return this.status === 429 || (this.forbiddenIsLimit && this.status === 403);
  }
  /** Retry-After 换成毫秒；没有或看不懂就用 fallback */
  backoffMs(fallback: number): number {
    const sec = Number(this.retryAfter);
    return Number.isFinite(sec) && sec > 0 ? Math.max(fallback, Math.min(sec * 1000, 30 * 60_000)) : fallback;
  }
}

// ---------- 批量商店数据：IStoreBrowseService/GetItems ----------
// 走 api.steampowered.com，带 key，按 key 计额度（每天 10 万次），不吃商店那边按 IP 算的严格限流。
// 一次请求拿一批游戏的名字、图片、简介、开发商、发行日期、标签、价格和评测摘要。

/** 商店给的一条游戏数据，已经整理成要存的样子 */
export interface StoreItem {
  appid: number;
  ok: boolean;
  name: string | null;
  is_free: boolean | null;
  header_image: string | null;
  cover_image: string | null;
  hero_image: string | null;
  developers: string[] | null;
  publishers: string[] | null;
  /** 按权重从高到低 */
  tagids: number[];
  release_year: number | null;
  short_desc: string | null;
  /** 不免费但商店没有可买的选项时为 null */
  price: AppDetails["price"];
  reviews: ReviewSummary;
}

const ASSET_BASE = "https://shared.cloudflare.steamstatic.com/store_item_assets/";

/** 地区代码对应的币种和符号，只在批量接口没给格式化好的价格时用 */
const CURRENCY: Record<string, [string, string]> = {
  cn: ["CNY", "¥"], us: ["USD", "$"], sg: ["SGD", "S$"], hk: ["HKD", "HK$"], tw: ["TWD", "NT$"],
  jp: ["JPY", "¥"], kr: ["KRW", "₩"], gb: ["GBP", "£"], de: ["EUR", "€"], fr: ["EUR", "€"],
};

export function formatPrice(cents: number, cc: string): string {
  const sym = CURRENCY[cc.toLowerCase()]?.[1] ?? "";
  const n = (cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return sym ? `${sym} ${n}` : n;
}

/** 名字列表：老版本给字符串数组，新版本给 [{name}] */
function creatorNames(v: unknown): string[] | null {
  if (!Array.isArray(v)) return null;
  return names(v.map((x) => (typeof x === "string" ? x : (x as { name?: unknown })?.name)));
}

export function parseStoreItems(json: unknown, cc: string): StoreItem[] {
  const items = (json as { response?: { store_items?: Record<string, unknown>[] } })?.response?.store_items;
  if (!Array.isArray(items)) return [];
  const out: StoreItem[] = [];
  for (const it of items) {
    const appid = Number(it.appid ?? it.id);
    if (!Number.isInteger(appid) || appid <= 0) continue;
    const ok = Number(it.success) === 1;
    const assets = (it.assets ?? {}) as Record<string, unknown>;
    const fmt = typeof assets.asset_url_format === "string" ? assets.asset_url_format : null;
    const asset = (k: string) =>
      fmt && typeof assets[k] === "string" && assets[k] ? ASSET_BASE + fmt.replace("${FILENAME}", assets[k] as string) : null;
    const info = (it.basic_info ?? {}) as Record<string, unknown>;
    const rel = (it.release ?? {}) as Record<string, unknown>;
    const relSec = Number(rel.original_release_date) || Number(rel.steam_release_date) || 0;
    const tags = Array.isArray(it.tags)
      ? (it.tags as { tagid?: unknown; weight?: unknown }[])
          .filter((t) => Number.isInteger(Number(t?.tagid)))
          .sort((a, b) => Number(b.weight ?? 0) - Number(a.weight ?? 0))
          .map((t) => Number(t.tagid))
      : Array.isArray(it.tagids)
        ? (it.tagids as unknown[]).map(Number).filter(Number.isInteger)
        : [];
    const bp = it.best_purchase_option as Record<string, unknown> | undefined;
    const final = bp ? Number(bp.final_price_in_cents) : NaN;
    const isFree = typeof it.is_free === "boolean" ? it.is_free : ok ? false : null;
    const sum = ((it.reviews as Record<string, unknown> | undefined)?.summary_filtered ?? {}) as Record<string, unknown>;
    const total = Number(sum.review_count) || 0;
    const pct = Number(sum.percent_positive);
    const positive = total && Number.isFinite(pct) ? Math.round((total * pct) / 100) : 0;
    out.push({
      appid,
      ok,
      name: typeof it.name === "string" && it.name ? it.name : null,
      is_free: isFree,
      header_image: asset("header"),
      cover_image: asset("library_capsule"),
      hero_image: asset("library_hero"),
      developers: creatorNames(info.developers),
      publishers: creatorNames(info.publishers),
      tagids: tags.slice(0, 12),
      release_year: relSec > 0 ? new Date(relSec * 1000).getUTCFullYear() : null,
      short_desc:
        typeof info.short_description === "string" ? plainText(info.short_description).slice(0, 600) || null : null,
      price:
        ok && !isFree && Number.isFinite(final)
          ? {
              currency: CURRENCY[cc.toLowerCase()]?.[0] ?? "",
              initial: Number(bp!.original_price_in_cents) || final,
              final,
              discount: Number(bp!.discount_pct) || 0,
              formatted:
                typeof bp!.formatted_final_price === "string" && bp!.formatted_final_price
                  ? bp!.formatted_final_price
                  : formatPrice(final, cc),
            }
          : null,
      reviews: {
        score: Number.isFinite(Number(sum.review_score)) && sum.review_score !== undefined ? Number(sum.review_score) : null,
        score_desc: typeof sum.review_score_label === "string" && sum.review_score_label ? sum.review_score_label : null,
        positive,
        negative: total - positive,
        total,
      },
    });
  }
  return out;
}

/** 一次最多放多少个游戏。官方没写上限，社区实测 200 也行，这里保守用 50 */
export const STORE_ITEMS_MAX = 50;

export async function fetchStoreItems(key: string, appids: number[], cc: string, lang: string): Promise<StoreItem[]> {
  const input = {
    ids: appids.map((appid) => ({ appid })),
    context: { language: lang, country_code: cc.toUpperCase(), steam_realm: 1 },
    data_request: {
      include_assets: true,
      include_release: true,
      include_basic_info: true,
      include_reviews: true,
      include_tag_count: 12,
    },
  };
  const u = new URL("https://api.steampowered.com/IStoreBrowseService/GetItems/v1/");
  u.search = new URLSearchParams({ key, input_json: JSON.stringify(input) }).toString();
  const res = await fetch(u);
  if (!res.ok) throw new SteamHttpError("GetItems", res.status, res.headers.get("retry-after"), false);
  return parseStoreItems(await res.json(), cc);
}

/** 标签 id 到名字。整个列表一次请求就拿完，几百条 */
export function parseTagList(json: unknown): { tagid: number; name: string }[] {
  const tags = (json as { response?: { tags?: { tagid?: unknown; name?: unknown }[] } })?.response?.tags;
  if (!Array.isArray(tags)) return [];
  return tags
    .filter((t) => Number.isInteger(Number(t?.tagid)) && typeof t?.name === "string" && t.name.trim())
    .map((t) => ({ tagid: Number(t.tagid), name: (t.name as string).trim() }));
}

export async function fetchTagList(key: string, lang: string): Promise<{ tagid: number; name: string }[]> {
  const u = new URL("https://api.steampowered.com/IStoreService/GetTagList/v1/");
  u.search = new URLSearchParams({ key, language: lang }).toString();
  const res = await fetch(u);
  if (!res.ok) throw new SteamHttpError("GetTagList", res.status, res.headers.get("retry-after"), false);
  return parseTagList(await res.json());
}

/** 封面图代理只放行 Steam 自己的图片域名，避免成为开放代理 */
export function isAllowedImageUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return false;
  const h = u.hostname;
  return h.endsWith(".steamstatic.com") || h === "steamcdn-a.akamaihd.net";
}
