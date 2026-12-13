import { appWriteStatements, getAppInfo, needsFill } from "./db";
import type { Env, FillMessage } from "./env";
import { chunk, numberOr, sleep } from "./http";
import { limiter } from "./ratelimit";
import { fetchAppDetails, fetchReviewSummary, SteamHttpError, type AppDetails, type ReviewSummary } from "./steam";

/** 被限流后冷却多久 */
const PENALTY_MS = 5 * 60_000;
/** 令牌桶排得太远时，不在这里干等，把消息放回队列 */
const MAX_INLINE_WAIT_MS = 60_000;

/** 把需要补数据的游戏分批放进队列 */
export async function enqueueFill(env: Env, appids: number[], cc: string): Promise<number> {
  if (appids.length === 0) return 0;
  const per = Math.max(1, numberOr(env.APPIDS_PER_MESSAGE, 10));
  const batches = chunk(appids, per);
  // sendBatch 每次最多 100 条消息
  for (const group of chunk(batches, 100)) {
    await env.FILL_QUEUE.sendBatch(group.map((ids) => ({ body: { appids: ids, cc } })));
  }
  return batches.length;
}

export async function handleFillMessage(env: Env, msg: Message<FillMessage>): Promise<void> {
  const { appids, cc } = msg.body;
  const interval = numberOr(env.STORE_MIN_INTERVAL_MS, 1500);
  const rl = limiter(env);
  const info = await getAppInfo(env.DB, appids, cc);
  const now = Date.now();
  const writes: D1PreparedStatement[] = [];

  try {
    for (const appid of appids) {
      const need = needsFill(info.get(appid), now);
      const calls = Number(need.details) + Number(need.reviews);
      if (calls === 0) continue; // 别的消息已经补过了

      const wait = await rl.reserve(interval, calls);
      if (wait > MAX_INLINE_WAIT_MS) {
        // 先把已拿到的写进去，剩下的稍后重试
        await flush(env, writes);
        msg.retry({ delaySeconds: Math.ceil(wait / 1000) });
        return;
      }
      await sleep(wait);

      let details: AppDetails | null = null;
      let reviews: ReviewSummary | null = null;
      if (need.details) {
        details = await fetchAppDetails(appid, cc, env.STORE_LANG);
        if (need.reviews) await sleep(interval);
      }
      if (need.reviews) {
        reviews = await fetchReviewSummary(appid, env.STORE_LANG);
      }
      writes.push(...appWriteStatements(env.DB, appid, cc, details, reviews));
    }
    await flush(env, writes);
    msg.ack();
  } catch (err) {
    await flush(env, writes);
    if (err instanceof SteamHttpError && err.rateLimited) {
      console.warn(`rate limited by ${err.endpoint} (${err.status}), backing off`);
      await rl.penalize(PENALTY_MS);
      msg.retry({ delaySeconds: PENALTY_MS / 1000 });
      return;
    }
    console.error("fill failed", err);
    msg.retry();
  }
}

async function flush(env: Env, writes: D1PreparedStatement[]) {
  if (writes.length > 0) {
    await env.DB.batch(writes.splice(0));
  }
}
