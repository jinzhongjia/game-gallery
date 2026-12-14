import {
  appWriteStatements,
  getAppInfo,
  getTagNames,
  metacriticStatement,
  needsFill,
  recordFromDetails,
  recordFromItem,
  saveTagNames,
  type AppInfo,
} from "./db";
import { TTL, type Env, type FillMessage } from "./env";
import { chunk, numberOr, sleep } from "./http";
import { limiter } from "./ratelimit";
import {
  fetchAppDetails,
  fetchReviewSummary,
  fetchStoreItems,
  fetchTagList,
  SteamHttpError,
  STORE_ITEMS_MAX,
  type AppDetails,
  type ReviewSummary,
} from "./steam";

/** 商店接口被限流后冷却多久（没有 Retry-After 时） */
const STORE_PENALTY_MS = 5 * 60_000;
/** Web API 被限流后冷却多久（没有 Retry-After 时） */
const WEBAPI_PENALTY_MS = 2 * 60_000;
/** 令牌桶排得太远时，不在这里干等，把消息放回队列 */
const MAX_INLINE_WAIT_MS = 60_000;
/** 一个 Metacritic 消息放几个游戏 */
const METACRITIC_PER_MESSAGE = 10;

/**
 * 把需要补数据的游戏分批放进队列。
 * items：一条消息就是一次批量请求，默认 50 个游戏；metacritic：每条 10 个，走慢速的商店接口
 */
export async function enqueueFill(
  env: Env,
  appids: number[],
  cc: string,
  kind: FillMessage["kind"] = "items",
  lang: string = env.STORE_LANG,
): Promise<number> {
  if (appids.length === 0) return 0;
  const per =
    kind === "metacritic"
      ? METACRITIC_PER_MESSAGE
      : Math.min(STORE_ITEMS_MAX, Math.max(1, numberOr(env.APPIDS_PER_MESSAGE, STORE_ITEMS_MAX)));
  const batches = chunk(appids, per);
  // sendBatch 每次最多 100 条消息
  for (const group of chunk(batches, 100)) {
    await env.FILL_QUEUE.sendBatch(group.map((ids) => ({ body: { appids: ids, cc, lang, kind } })));
  }
  return batches.length;
}

export async function handleFillMessage(env: Env, msg: Message<FillMessage>): Promise<void> {
  if (msg.body.kind === "metacritic") return fillMetacritic(env, msg);
  return fillItems(env, msg);
}

/** 主路径：一次 GetItems 补一整批游戏的详情、价格和评测 */
async function fillItems(env: Env, msg: Message<FillMessage>): Promise<void> {
  const { appids, cc } = msg.body;
  const lang = msg.body.lang || env.STORE_LANG;
  const info = await getAppInfo(env.DB, appids, cc, lang);
  const now = Date.now();
  const todo = appids.filter((id) => {
    const n = needsFill(info.get(id), now);
    return n.details || n.reviews;
  });
  if (todo.length === 0) return msg.ack(); // 别的消息已经补过了

  const rl = limiter(env, "steam-webapi");
  const interval = numberOr(env.WEBAPI_MIN_INTERVAL_MS, 1000);
  const wait = await rl.reserve(interval, 1);
  if (wait > MAX_INLINE_WAIT_MS) return msg.retry({ delaySeconds: Math.ceil(wait / 1000) });
  await sleep(wait);

  let items;
  try {
    items = await fetchStoreItems(env.STEAM_API_KEY, todo, cc, lang);
  } catch (err) {
    if (err instanceof SteamHttpError && err.rateLimited) {
      const ms = err.backoffMs(WEBAPI_PENALTY_MS);
      console.warn(`rate limited by ${err.endpoint} (${err.status}), backing off ${ms} ms`);
      await rl.penalize(ms);
      return msg.retry({ delaySeconds: Math.ceil(ms / 1000) });
    }
    // 批量接口出别的问题（改版、key 不对），退回一个一个查的老路，网站照常能用
    console.warn("GetItems failed, falling back to appdetails", err);
    return fillPerApp(env, msg, todo, info);
  }

  const tagNames = await tagNamesFor(env, rl, interval, lang);
  const writes: D1PreparedStatement[] = [];
  const got = new Set<number>();
  for (const it of items) {
    if (!todo.includes(it.appid) || got.has(it.appid)) continue;
    got.add(it.appid);
    writes.push(...appWriteStatements(env.DB, it.appid, cc, lang, recordFromItem(it, tagNames), it.reviews));
  }
  await flush(env, writes);

  // 批量接口漏掉的游戏，走老路补
  const missing = todo.filter((id) => !got.has(id));
  if (missing.length) {
    console.warn(`GetItems skipped ${missing.length} apps, using appdetails`);
    return fillPerApp(env, msg, missing, info);
  }
  msg.ack();
}

/** 标签名字：缓存在 D1，没有或过期了才去 Steam 拉一次（失败就先用旧的） */
async function tagNamesFor(
  env: Env,
  rl: ReturnType<typeof limiter>,
  interval: number,
  lang: string,
): Promise<Map<number, string>> {
  const { names, updatedAt } = await getTagNames(env.DB, lang);
  if (names.size > 0 && Date.now() - updatedAt < TTL.tags) return names;
  try {
    await sleep(await rl.reserve(interval, 1));
    const tags = await fetchTagList(env.STEAM_API_KEY, lang);
    await saveTagNames(env.DB, lang, tags);
    return tags.length ? new Map(tags.map((t) => [t.tagid, t.name])) : names;
  } catch (err) {
    console.warn("tag list failed", err);
    return names;
  }
}

/** 备用路径：appdetails + GetAppReviews 一个一个查，走商店的严格令牌桶 */
async function fillPerApp(env: Env, msg: Message<FillMessage>, appids: number[], info: Map<number, AppInfo>) {
  const { cc } = msg.body;
  const lang = msg.body.lang || env.STORE_LANG;
  const interval = numberOr(env.STORE_MIN_INTERVAL_MS, 1500);
  const rl = limiter(env, "steam-store");
  const now = Date.now();
  const writes: D1PreparedStatement[] = [];
  try {
    for (const appid of appids) {
      const need = needsFill(info.get(appid), now);
      const wait = await rl.reserve(interval, 1);
      if (wait > MAX_INLINE_WAIT_MS) {
        // 先把已拿到的写进去，剩下的稍后重试
        await flush(env, writes);
        return msg.retry({ delaySeconds: Math.ceil(wait / 1000) });
      }
      await sleep(wait);
      let details: AppDetails | null = null;
      let reviews: ReviewSummary | null = null;
      if (need.details) details = await fetchAppDetails(appid, cc, lang);
      // 评测摘要走 Web API，不占商店的额度
      if (need.reviews) reviews = await fetchReviewSummary(appid, lang);
      writes.push(...appWriteStatements(env.DB, appid, cc, lang, details && recordFromDetails(details), reviews));
    }
    await flush(env, writes);
    msg.ack();
  } catch (err) {
    await flush(env, writes);
    if (err instanceof SteamHttpError && err.rateLimited) {
      const ms = err.backoffMs(STORE_PENALTY_MS);
      console.warn(`rate limited by ${err.endpoint} (${err.status}), backing off ${ms} ms`);
      await rl.penalize(ms);
      return msg.retry({ delaySeconds: Math.ceil(ms / 1000) });
    }
    console.error("fill failed", err);
    msg.retry();
  }
}

/** 后台慢慢补 Metacritic：只有 appdetails 有，用商店的严格令牌桶，不影响游戏库显示 */
async function fillMetacritic(env: Env, msg: Message<FillMessage>) {
  const { appids, cc } = msg.body;
  const lang = msg.body.lang || env.STORE_LANG;
  const interval = numberOr(env.STORE_MIN_INTERVAL_MS, 1500);
  const rl = limiter(env, "steam-store");
  const writes: D1PreparedStatement[] = [];
  try {
    for (const appid of appids) {
      const wait = await rl.reserve(interval, 1);
      if (wait > MAX_INLINE_WAIT_MS) {
        await flush(env, writes);
        return msg.retry({ delaySeconds: Math.ceil(wait / 1000) });
      }
      await sleep(wait);
      const d = await fetchAppDetails(appid, cc, lang);
      writes.push(metacriticStatement(env.DB, appid, d.metacritic));
    }
    await flush(env, writes);
    msg.ack();
  } catch (err) {
    await flush(env, writes);
    if (err instanceof SteamHttpError && err.rateLimited) {
      const ms = err.backoffMs(STORE_PENALTY_MS);
      console.warn(`rate limited by ${err.endpoint} (${err.status}), backing off ${ms} ms`);
      await rl.penalize(ms);
      return msg.retry({ delaySeconds: Math.ceil(ms / 1000) });
    }
    console.error("metacritic fill failed", err);
    msg.retry();
  }
}

async function flush(env: Env, writes: D1PreparedStatement[]) {
  if (writes.length > 0) {
    await env.DB.batch(writes.splice(0));
  }
}
