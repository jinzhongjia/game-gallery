import { TTL, type Env } from "./env";
import type { AppDetails, OwnedGame, ReviewSummary } from "./steam";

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

export async function saveLibrary(db: D1Database, steamid: string, visible: boolean, games: OwnedGame[]) {
  await db
    .prepare(
      `INSERT INTO libraries (steamid, visible, game_count, games_json, synced_at) VALUES (?1, ?2, ?3, ?4, ?5)
       ON CONFLICT(steamid) DO UPDATE SET visible = ?2, game_count = ?3, games_json = ?4, synced_at = ?5`,
    )
    .bind(steamid, visible ? 1 : 0, games.length, JSON.stringify(games), Date.now())
    .run();
}

export interface LibraryRow {
  fill_queued_at: number | null;
  visible: number;
  game_count: number;
  games_json: string;
  synced_at: number;
}

export async function getLibrary(db: D1Database, steamid: string) {
  return db
    .prepare(`SELECT visible, game_count, games_json, synced_at, fill_queued_at FROM libraries WHERE steamid = ?1`)
    .bind(steamid)
    .first<LibraryRow>();
}

export interface AppInfo {
  appid: number;
  ok: number | null;
  header_image: string | null;
  metacritic: number | null;
  is_free: number | null;
  developers: string | null;
  publishers: string | null;
  genres: string | null;
  release_year: number | null;
  short_desc: string | null;
  details_at: number | null;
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
export async function getAppInfo(db: D1Database, appids: number[], cc: string): Promise<Map<number, AppInfo>> {
  const out = new Map<number, AppInfo>();
  if (appids.length === 0) return out;
  const { results } = await db
    .prepare(
      `SELECT j.value AS appid,
              a.ok, a.header_image, a.metacritic, a.is_free, a.updated_at AS details_at,
              a.developers, a.publishers, a.genres, a.release_year, a.short_desc,
              p.currency, p.initial, p.final, p.discount, p.formatted, p.updated_at AS price_at,
              r.score, r.score_desc, r.positive, r.negative, r.total, r.updated_at AS reviews_at
         FROM json_each(?1) j
         LEFT JOIN apps a ON a.appid = j.value
         LEFT JOIN app_prices p ON p.appid = j.value AND p.cc = ?2
         LEFT JOIN app_reviews r ON r.appid = j.value`,
    )
    .bind(JSON.stringify(appids), cc)
    .all<AppInfo>();
  for (const r of results) out.set(Number(r.appid), r);
  return out;
}

/** 哪些游戏需要去商店补数据 */
export function needsFill(info: AppInfo | undefined, now: number): { details: boolean; reviews: boolean } {
  const detailsStale =
    !info || info.details_at === null || now - info.details_at > TTL.details;
  // 免费游戏和下架游戏没有价格行，以 apps.updated_at 为准
  const priceStale =
    info?.ok === 1 && info.is_free !== 1 && (info.price_at === null || now - info.price_at > TTL.price);
  const reviewsStale = !info || info.reviews_at === null || now - info.reviews_at > TTL.reviews;
  return { details: detailsStale || priceStale, reviews: reviewsStale };
}

export function appWriteStatements(
  db: D1Database,
  appid: number,
  cc: string,
  details: AppDetails | null,
  reviews: ReviewSummary | null,
): D1PreparedStatement[] {
  const now = Date.now();
  const stmts: D1PreparedStatement[] = [];
  if (details) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO apps (appid, ok, name, header_image, metacritic, is_free, updated_at,
                             developers, publishers, genres, release_year, short_desc)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
           ON CONFLICT(appid) DO UPDATE SET ok = ?2, name = COALESCE(?3, name), header_image = COALESCE(?4, header_image),
             metacritic = ?5, is_free = ?6, updated_at = ?7,
             developers = COALESCE(?8, developers), publishers = COALESCE(?9, publishers), genres = COALESCE(?10, genres),
             release_year = COALESCE(?11, release_year), short_desc = COALESCE(?12, short_desc)`,
        )
        .bind(
          appid,
          details.ok ? 1 : 0,
          details.name,
          details.header_image,
          details.metacritic,
          details.is_free === null ? null : details.is_free ? 1 : 0,
          now,
          details.developers,
          details.publishers,
          details.genres,
          details.release_year,
          details.short_desc,
        ),
    );
    if (details.price) {
      const p = details.price;
      stmts.push(
        db
          .prepare(
            `INSERT INTO app_prices (appid, cc, currency, initial, final, discount, formatted, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
             ON CONFLICT(appid, cc) DO UPDATE SET currency = ?3, initial = ?4, final = ?5, discount = ?6,
               formatted = ?7, updated_at = ?8`,
          )
          .bind(appid, cc, p.currency, p.initial, p.final, p.discount, p.formatted, now),
      );
    }
  }
  if (reviews) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO app_reviews (appid, score, score_desc, positive, negative, total, updated_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
           ON CONFLICT(appid) DO UPDATE SET score = ?2, score_desc = ?3, positive = ?4, negative = ?5,
             total = ?6, updated_at = ?7`,
        )
        .bind(appid, reviews.score, reviews.score_desc, reviews.positive, reviews.negative, reviews.total, now),
    );
  }
  return stmts;
}

export async function markFillQueued(db: D1Database, steamid: string, at: number) {
  await db.prepare(`UPDATE libraries SET fill_queued_at = ?2 WHERE steamid = ?1`).bind(steamid, at).run();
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
    db.prepare(`DELETE FROM libraries WHERE steamid = ?1`).bind(steamid),
    db.prepare(`DELETE FROM achievements WHERE steamid = ?1`).bind(steamid),
    db.prepare(`DELETE FROM users WHERE steamid = ?1`).bind(steamid),
  ]);
}

/** 定时任务：找最旧的价格和评分去刷新 */
export async function staleAppids(db: D1Database, cc: string, limit: number): Promise<number[]> {
  const now = Date.now();
  const { results } = await db
    .prepare(
      `SELECT appid FROM (
         SELECT appid, updated_at FROM app_prices WHERE cc = ?1 AND updated_at < ?2
         UNION ALL
         SELECT appid, updated_at FROM app_reviews WHERE updated_at < ?3
       ) GROUP BY appid ORDER BY MIN(updated_at) LIMIT ?4`,
    )
    .bind(cc, now - TTL.price, now - TTL.reviews, limit)
    .all<{ appid: number }>();
  return results.map((r) => r.appid);
}

export type { Env };
