import { TTL, type Env } from "./env";
import { joinGenres } from "./i18n";
import type { AppDetails, OwnedGame, ReviewSummary, StoreItem } from "./steam";

export async function upsertUser(db: D1Database, steamid: string, persona: string | null, avatar: string | null) {
  const now = Date.now();
  await db
    .prepare(
      `INSERT INTO users (steamid, persona, avatar, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?4)
       ON CONFLICT(steamid) DO UPDATE SET persona = ?2, avatar = ?3, updated_at = ?4`,
    )
    .bind(steamid, persona, avatar, now)
    .run();
}

export async function createSession(db: D1Database, tokenHash: string, steamid: string) {
  await db
    .prepare(`INSERT INTO sessions (token_hash, steamid, expires_at) VALUES (?1, ?2, ?3)`)
    .bind(tokenHash, steamid, Date.now() + TTL.session)
    .run();
}

export async function sessionUser(db: D1Database, tokenHash: string): Promise<string | null> {
  const row = await db
    .prepare(`SELECT steamid FROM sessions WHERE token_hash = ?1 AND expires_at > ?2`)
    .bind(tokenHash, Date.now())
    .first<{ steamid: string }>();
  return row?.steamid ?? null;
}

export async function deleteSession(db: D1Database, tokenHash: string) {
  await db.prepare(`DELETE FROM sessions WHERE token_hash = ?1`).bind(tokenHash).run();
}

export async function getUser(db: D1Database, steamid: string) {
  return db
    .prepare(`SELECT steamid, persona, avatar FROM users WHERE steamid = ?1`)
    .bind(steamid)
    .first<{ steamid: string; persona: string | null; avatar: string | null }>();
}

/**
 * 同步一次游戏库：一个事务里写同步状态、删掉已经不在库里的游戏、插入或更新其余游戏。
 * 游戏列表用一个 JSON 参数传进去，避开 D1 每条语句 100 个参数的限制；没变化的行不写，省写入额度
 */
export async function saveLibrary(db: D1Database, steamid: string, visible: boolean, games: OwnedGame[]) {
  const list = JSON.stringify(games);
  await db.batch([
    db
      .prepare(
        `INSERT INTO libraries (steamid, visible, game_count, synced_at) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(steamid) DO UPDATE SET visible = ?2, game_count = ?3, synced_at = ?4`,
      )
      .bind(steamid, visible ? 1 : 0, games.length, Date.now()),
    db
      .prepare(
        `DELETE FROM user_games WHERE steamid = ?1
           AND appid NOT IN (SELECT json_extract(value, '$.appid') FROM json_each(?2))`,
      )
      .bind(steamid, list),
    db
      .prepare(
        `INSERT INTO user_games (steamid, appid, name, playtime, playtime_2weeks, last_played_at, icon)
         SELECT ?1, json_extract(value, '$.appid'), json_extract(value, '$.name'), json_extract(value, '$.playtime'),
                json_extract(value, '$.playtime_2weeks'), json_extract(value, '$.last_played_at'), json_extract(value, '$.icon')
           FROM json_each(?2) WHERE true
         ON CONFLICT(steamid, appid) DO UPDATE SET
           name = excluded.name, playtime = excluded.playtime, playtime_2weeks = excluded.playtime_2weeks,
           last_played_at = excluded.last_played_at, icon = excluded.icon
         WHERE user_games.name IS NOT excluded.name OR user_games.playtime IS NOT excluded.playtime
            OR user_games.playtime_2weeks IS NOT excluded.playtime_2weeks
            OR user_games.last_played_at IS NOT excluded.last_played_at OR user_games.icon IS NOT excluded.icon`,
      )
      .bind(steamid, list),
  ]);
}

export interface LibraryRow {
  fill_queued_at: number | null;
  visible: number;
  game_count: number;
  synced_at: number;
}

/** 同步状态（不含游戏列表） */
export async function getLibrary(db: D1Database, steamid: string) {
  return db
    .prepare(`SELECT visible, game_count, synced_at, fill_queued_at FROM libraries WHERE steamid = ?1`)
    .bind(steamid)
    .first<LibraryRow>();
}

/** 这个用户拥有的游戏，连同全站缓存的商店数据（按指定地区和语言），一条查询拿全 */
const LIBRARY_VIEW_SQL = `
  SELECT g.appid, g.name, g.playtime, g.playtime_2weeks, g.last_played_at, g.icon,
         a.ok, a.header_image, a.cover_image, a.hero_image, a.metacritic, a.metacritic_at, a.is_free,
         a.updated_at AS details_at, a.developers, a.publishers, a.release_year,
         i.name AS i18n_name, i.genres, i.short_desc, i.updated_at AS i18n_at,
         p.currency, p.initial, p.final, p.discount, p.formatted, p.updated_at AS price_at,
         r.score, i.score_desc, r.positive, r.negative, r.total, r.updated_at AS reviews_at
    FROM user_games g
    LEFT JOIN apps a ON a.appid = g.appid
    LEFT JOIN app_i18n i ON i.appid = g.appid AND i.lang = ?3
    LEFT JOIN app_prices p ON p.appid = g.appid AND p.cc = ?2
    LEFT JOIN app_reviews r ON r.appid = g.appid
   WHERE g.steamid = ?1`;

export type LibraryGame = OwnedGame & AppInfo;

/**
 * 读游戏库页面要的全部数据：同步状态和每个游戏的合并数据放进一个 batch，只跑一趟 D1。
 * 前端补数据期间每几秒轮询一次，这里越省越好
 */
export async function getLibraryView(db: D1Database, steamid: string, cc: string, lang: string) {
  const [lib, games] = await db.batch([
    db
      .prepare(
        `SELECT l.visible, l.game_count, l.synced_at, f.queued_at AS fill_queued_at
           FROM libraries l
           LEFT JOIN library_fills f ON f.steamid = l.steamid AND f.lang = ?2 AND f.cc = ?3
          WHERE l.steamid = ?1`,
      )
      .bind(steamid, lang, cc),
    db.prepare(LIBRARY_VIEW_SQL).bind(steamid, cc, lang),
  ]);
  return {
    lib: ((lib!.results as LibraryRow[])[0] ?? null) as LibraryRow | null,
    games: games!.results as LibraryGame[],
  };
}

export async function ownsGame(db: D1Database, steamid: string, appid: number): Promise<boolean> {
  const row = await db
    .prepare(`SELECT 1 AS x FROM user_games WHERE steamid = ?1 AND appid = ?2`)
    .bind(steamid, appid)
    .first<{ x: number }>();
  return !!row;
}

export interface AppInfo {
  appid: number;
  ok: number | null;
  header_image: string | null;
  cover_image: string | null;
  hero_image: string | null;
  metacritic: number | null;
  /** NULL = Metacritic 还没查过 */
  metacritic_at: number | null;
  is_free: number | null;
  developers: string | null;
  publishers: string | null;
  i18n_name: string | null;
  genres: string | null;
  release_year: number | null;
  short_desc: string | null;
  details_at: number | null;
  i18n_at: number | null;
  currency: string | null;
  initial: number | null;
  final: number | null;
  discount: number | null;
  formatted: string | null;
  price_at: number | null;
  score: number | null;
  score_desc: string | null;
  positive: number | null;
  negative: number | null;
  total: number | null;
  reviews_at: number | null;
}

/** 一次查询取出一批游戏的全站缓存数据。用 json_each 传数组，避开 D1 每条语句 100 个参数的限制 */
export async function getAppInfo(db: D1Database, appids: number[], cc: string, lang: string): Promise<Map<number, AppInfo>> {
  const out = new Map<number, AppInfo>();
  if (appids.length === 0) return out;
  const { results } = await db
    .prepare(
      `SELECT j.value AS appid,
              a.ok, a.header_image, a.cover_image, a.hero_image, a.metacritic, a.metacritic_at, a.is_free,
              a.updated_at AS details_at, a.developers, a.publishers, a.release_year,
              i.name AS i18n_name, i.genres, i.short_desc, i.updated_at AS i18n_at,
              p.currency, p.initial, p.final, p.discount, p.formatted, p.updated_at AS price_at,
              r.score, i.score_desc, r.positive, r.negative, r.total, r.updated_at AS reviews_at
         FROM json_each(?1) j
         LEFT JOIN apps a ON a.appid = j.value
         LEFT JOIN app_i18n i ON i.appid = j.value AND i.lang = ?3
         LEFT JOIN app_prices p ON p.appid = j.value AND p.cc = ?2
         LEFT JOIN app_reviews r ON r.appid = j.value`,
    )
    .bind(JSON.stringify(appids), cc, lang)
    .all<AppInfo>();
  for (const r of results) out.set(Number(r.appid), r);
  return out;
}

/** 哪些游戏需要去商店补数据 */
export function needsFill(info: AppInfo | undefined, now: number): { details: boolean; reviews: boolean } {
  const detailsStale = !info || info.details_at === null || now - info.details_at > TTL.details;
  const i18nStale = !info || info.i18n_at === null || now - info.i18n_at > TTL.details;
  // 免费游戏和下架游戏没有价格行，以 apps.updated_at / app_i18n.updated_at 为准
  const priceStale =
    info?.ok === 1 && info.is_free !== 1 && (info.price_at === null || now - info.price_at > TTL.price);
  const reviewsStale = !info || info.reviews_at === null || now - info.reviews_at > TTL.reviews;
  return { details: detailsStale || i18nStale || priceStale, reviews: reviewsStale };
}

/** 一款游戏要写进去的商店数据，两种来源（批量接口、appdetails）都先整理成这个样子 */
export interface AppRecord {
  ok: boolean;
  name: string | null;
  is_free: boolean | null;
  header_image: string | null;
  cover_image: string | null;
  hero_image: string | null;
  /** undefined = 这次的来源没有 Metacritic，保留旧值 */
  metacritic?: number | null;
  developers: string[] | null;
  publishers: string[] | null;
  genres: string[] | null;
  release_year: number | null;
  short_desc: string | null;
  price: AppDetails["price"];
}

export function recordFromDetails(d: AppDetails): AppRecord {
  return { ...d, cover_image: null, hero_image: null };
}

/**
 * 不算“类型”的标签：玩法人数、视角、收费方式、配乐、手柄这类功能标签，和几个纯氛围标签。
 * 实测 Portal 2 排在最前的是「单人」、TF2 是「免费开玩」，直接拿来当类型不对
 */
const NOT_GENRE_TAGS = new Set([
  4182, // 单人
  3859, // 多人
  113, // 免费开玩
  3839, // 第一人称
  1697, // 第三人称
  1685, // 合作
  3843, // 在线合作
  3841, // 本地合作
  7368, // 本地多人
  1775, // 玩家对战
  493, // 抢先体验
  1756, // 出色的配乐
  7481, // 控制器
  5923, // 黑色幽默
  4166, // 氛围
]);

/** 批量接口只给标签 id，类型取排在前面、不是功能标签的三个标签的名字 */
export function recordFromItem(it: StoreItem, tagNames: Map<number, string>): AppRecord {
  const genres = it.tagids
    .filter((id) => !NOT_GENRE_TAGS.has(id))
    .map((id) => tagNames.get(id))
    .filter((x): x is string => !!x)
    .slice(0, 3);
  return { ...it, genres: genres.length ? genres : null };
}

const join = (list: string[] | null) => (list && list.length ? list.join("、") : null);

export function appWriteStatements(
  db: D1Database,
  appid: number,
  cc: string,
  lang: string,
  rec: AppRecord | null,
  reviews: ReviewSummary | null,
): D1PreparedStatement[] {
  const now = Date.now();
  const stmts: D1PreparedStatement[] = [];
  if (rec) {
    const mcKnown = rec.metacritic !== undefined;
    const genreStr = joinGenres(rec.genres, lang);
    const keepDefaultText = lang === "schinese";
    stmts.push(
      db
        .prepare(
          `INSERT INTO apps (appid, ok, name, header_image, metacritic, is_free, updated_at, release_year, short_desc,
                             developers, publishers, genres, cover_image, hero_image, metacritic_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, CASE WHEN ?15 THEN ?7 END)
           ON CONFLICT(appid) DO UPDATE SET ok = ?2, name = COALESCE(CASE WHEN ?16 THEN ?3 END, name, ?3),
             header_image = COALESCE(?4, header_image),
             metacritic = CASE WHEN ?15 THEN ?5 ELSE metacritic END,
             metacritic_at = CASE WHEN ?15 THEN ?7 ELSE metacritic_at END,
             is_free = ?6, updated_at = ?7,
             release_year = COALESCE(?8, release_year),
             short_desc = COALESCE(CASE WHEN ?16 THEN ?9 END, short_desc, ?9),
             developers = COALESCE(?10, developers), publishers = COALESCE(?11, publishers),
             genres = COALESCE(CASE WHEN ?16 THEN ?12 END, genres, ?12),
             cover_image = COALESCE(?13, cover_image), hero_image = COALESCE(?14, hero_image)`,
        )
        .bind(
          appid,
          rec.ok ? 1 : 0,
          rec.name,
          rec.header_image,
          rec.metacritic ?? null,
          rec.is_free === null ? null : rec.is_free ? 1 : 0,
          now,
          rec.release_year,
          rec.short_desc,
          join(rec.developers),
          join(rec.publishers),
          genreStr,
          rec.cover_image,
          rec.hero_image,
          mcKnown ? 1 : 0,
          keepDefaultText ? 1 : 0,
        ),
      db
        .prepare(
          `INSERT INTO app_i18n (appid, lang, name, genres, short_desc, score_desc, updated_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
           ON CONFLICT(appid, lang) DO UPDATE SET
             name = COALESCE(?3, name), genres = COALESCE(?4, genres),
             short_desc = COALESCE(?5, short_desc), score_desc = COALESCE(?6, score_desc),
             updated_at = ?7`,
        )
        .bind(appid, lang, rec.name, genreStr, rec.short_desc, reviews?.score_desc ?? null, now),
    );
    /* 开发商、发行商、类型另存一份到 app_terms（developer/publisher 不分语言用 ''，genre 按 lang 分开存） */
    const terms: [string, string, string[] | null][] = [
      ["developer", "", rec.developers],
      ["publisher", "", rec.publishers],
      ["genre", lang, rec.genres],
    ];
    for (const [kind, termLang, list] of terms) {
      if (!list || list.length === 0) continue;
      stmts.push(
        db.prepare(`DELETE FROM app_terms WHERE appid = ?1 AND kind = ?2 AND lang = ?3`).bind(appid, kind, termLang),
        db
          .prepare(
            `INSERT OR IGNORE INTO app_terms (appid, kind, lang, name, pos)
             SELECT ?1, ?2, ?3, value, key + 1 FROM json_each(?4)`,
          )
          .bind(appid, kind, termLang, JSON.stringify(list)),
      );
    }
    /* 要卖钱的游戏总写一行价格，商店暂时没有可买选项时写空价格，也记下查过的时间，免得一直重查 */
    if (rec.ok && rec.is_free !== true) {
      const p = rec.price;
      stmts.push(
        db
          .prepare(
            `INSERT INTO app_prices (appid, cc, currency, initial, final, discount, formatted, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
             ON CONFLICT(appid, cc) DO UPDATE SET currency = ?3, initial = ?4, final = ?5, discount = ?6,
               formatted = ?7, updated_at = ?8`,
          )
          .bind(appid, cc, p?.currency ?? null, p?.initial ?? null, p?.final ?? null, p?.discount ?? null, p?.formatted ?? null, now),
      );
    }
  } else if (reviews?.score_desc) {
    stmts.push(
      db
        .prepare(`UPDATE app_i18n SET score_desc = ?3 WHERE appid = ?1 AND lang = ?2`)
        .bind(appid, lang, reviews.score_desc),
    );
  }
  if (reviews) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO app_reviews (appid, score, score_desc, positive, negative, total, updated_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
           ON CONFLICT(appid) DO UPDATE SET score = ?2, score_desc = COALESCE(CASE WHEN ?8 THEN ?3 END, score_desc, ?3),
             positive = ?4, negative = ?5, total = ?6, updated_at = ?7`,
        )
        .bind(appid, reviews.score, reviews.score_desc, reviews.positive, reviews.negative, reviews.total, now, lang === "schinese" ? 1 : 0),
    );
  }
  return stmts;
}

/** 只补 Metacritic（来自 appdetails） */
export function metacriticStatement(db: D1Database, appid: number, score: number | null): D1PreparedStatement {
  return db
    .prepare(`UPDATE apps SET metacritic = ?2, metacritic_at = ?3 WHERE appid = ?1`)
    .bind(appid, score, Date.now());
}

/** 定时任务：还没查过（或很久没查）Metacritic 的游戏，没查过的先来 */
export async function metacriticPending(db: D1Database, limit: number): Promise<number[]> {
  const { results } = await db
    .prepare(
      `SELECT appid FROM apps WHERE ok = 1 AND (metacritic_at IS NULL OR metacritic_at < ?1)
        ORDER BY metacritic_at IS NOT NULL, metacritic_at LIMIT ?2`,
    )
    .bind(Date.now() - TTL.metacritic, limit)
    .all<{ appid: number }>();
  return results.map((r) => r.appid);
}

/** 标签名字表。返回空表或过期时由调用方去 Steam 拉 */
export async function getTagNames(db: D1Database, lang: string): Promise<{ names: Map<number, string>; updatedAt: number }> {
  const { results } = await db
    .prepare(`SELECT tagid, name, updated_at FROM tags WHERE lang = ?1`)
    .bind(lang)
    .all<{ tagid: number; name: string; updated_at: number }>();
  const names = new Map<number, string>();
  let updatedAt = 0;
  for (const r of results) {
    names.set(r.tagid, r.name);
    updatedAt = Math.max(updatedAt, r.updated_at);
  }
  return { names, updatedAt };
}

export async function saveTagNames(db: D1Database, lang: string, tags: { tagid: number; name: string }[]) {
  if (tags.length === 0) return;
  await db
    .prepare(
      `INSERT INTO tags (lang, tagid, name, updated_at)
       SELECT ?1, json_extract(value, '$.tagid'), json_extract(value, '$.name'), ?3 FROM json_each(?2) WHERE true
       ON CONFLICT(lang, tagid) DO UPDATE SET name = excluded.name, updated_at = excluded.updated_at`,
    )
    .bind(lang, JSON.stringify(tags), Date.now())
    .run();
}

export async function markFillQueued(db: D1Database, steamid: string, lang: string, cc: string, at: number) {
  await db
    .prepare(
      `INSERT INTO library_fills (steamid, lang, cc, queued_at) VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT(steamid, lang, cc) DO UPDATE SET queued_at = ?4`,
    )
    .bind(steamid, lang, cc, at)
    .run();
}

export async function getAchievements(db: D1Database, steamid: string, appid: number) {
  return db
    .prepare(`SELECT has_stats, unlocked, total, updated_at FROM achievements WHERE steamid = ?1 AND appid = ?2`)
    .bind(steamid, appid)
    .first<{ has_stats: number; unlocked: number | null; total: number | null; updated_at: number }>();
}

export async function saveAchievements(
  db: D1Database,
  steamid: string,
  appid: number,
  a: { has_stats: boolean; unlocked: number | null; total: number | null },
) {
  await db
    .prepare(
      `INSERT INTO achievements (steamid, appid, has_stats, unlocked, total, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
       ON CONFLICT(steamid, appid) DO UPDATE SET has_stats = ?3, unlocked = ?4, total = ?5, updated_at = ?6`,
    )
    .bind(steamid, appid, a.has_stats ? 1 : 0, a.unlocked, a.total, Date.now())
    .run();
}

/** “删除我的所有数据”：用户、会话、游戏库、成就。全站共享的游戏缓存不属于个人数据，保留 */
export async function deleteUserData(db: D1Database, steamid: string) {
  await db.batch([
    db.prepare(`DELETE FROM sessions WHERE steamid = ?1`).bind(steamid),
    db.prepare(`DELETE FROM user_games WHERE steamid = ?1`).bind(steamid),
    db.prepare(`DELETE FROM library_fills WHERE steamid = ?1`).bind(steamid),
    db.prepare(`DELETE FROM libraries WHERE steamid = ?1`).bind(steamid),
    db.prepare(`DELETE FROM achievements WHERE steamid = ?1`).bind(steamid),
    db.prepare(`DELETE FROM users WHERE steamid = ?1`).bind(steamid),
  ]);
}

/** 定时任务：删掉过期的登录会话 */
export async function deleteExpiredSessions(db: D1Database, now: number) {
  await db.prepare(`DELETE FROM sessions WHERE expires_at <= ?1`).bind(now).run();
}

/** 定时任务：找最旧的价格、本地化详情和评分去刷新 */
export async function staleAppids(db: D1Database, cc: string, lang: string, limit: number): Promise<number[]> {
  const now = Date.now();
  const { results } = await db
    .prepare(
      `SELECT appid FROM (
         SELECT appid, updated_at FROM app_prices WHERE cc = ?1 AND updated_at < ?2
         UNION ALL
         SELECT appid, updated_at FROM app_i18n WHERE lang = ?3 AND updated_at < ?4
         UNION ALL
         SELECT r.appid, r.updated_at FROM app_reviews r
           JOIN app_i18n i ON i.appid = r.appid AND i.lang = ?3
          WHERE r.updated_at < ?5
       ) GROUP BY appid ORDER BY MIN(updated_at) LIMIT ?6`,
    )
    .bind(cc, now - TTL.price, lang, now - TTL.details, now - TTL.reviews, limit)
    .all<{ appid: number }>();
  return results.map((r) => r.appid);
}

export type { Env };
