// Steam Web API（要 key）和商店接口（无文档、无 key）的请求与解析
export interface OwnedGame {
  appid: number;
  name: string;
  playtime: number | null; // 分钟；用户把总时长设为私密时为 null
  playtime_2weeks: number; // 分钟，最近两周
  last_played: number | null; // unix 秒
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
      last_played: typeof g.rtime_last_played === "number" && g.rtime_last_played > 0 ? g.rtime_last_played : null,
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
  developers: string | null;
  publishers: string | null;
  genres: string | null;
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
    developers: joinNames(d.developers),
    publishers: joinNames(d.publishers),
    genres: joinNames(Array.isArray(d.genres) ? (d.genres as { description?: unknown }[]).map((x) => x?.description) : null),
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

function joinNames(v: unknown): string | null {
  if (!Array.isArray(v)) return null;
  const names = v.filter((x): x is string => typeof x === "string" && x.trim() !== "").map((x) => x.trim());
  return names.length ? names.slice(0, 4).join("、") : null;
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
  if (!res.ok) throw new SteamHttpError("GetAppReviews", res.status, res.headers.get("retry-after"));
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
  constructor(public endpoint: string, public status: number, public retryAfter: string | null = null) {
    super(`${endpoint} HTTP ${status}`);
  }
  get rateLimited(): boolean {
    return this.status === 429 || this.status === 403;
  }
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
