import type { SteamRateLimiter } from "./ratelimit";

export interface FillMessage {
  appids: number[];
  cc: string;
  /** Steam 商店语言（schinese / english），省略时回退 env.STORE_LANG */
  lang?: string;
  /** items = 批量接口补商店数据（默认）；metacritic = 用 appdetails 慢慢补 Metacritic */
  kind?: "items" | "metacritic";
}

export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  FILL_QUEUE: Queue<FillMessage>;
  RATE_LIMITER: DurableObjectNamespace<SteamRateLimiter>;
  STEAM_API_KEY: string;
  DEBUG_TOKEN?: string;
  DEFAULT_CC: string;
  STORE_LANG: string;
  APPIDS_PER_MESSAGE: string;
  STORE_MIN_INTERVAL_MS: string;
  WEBAPI_MIN_INTERVAL_MS?: string;
}

export const HOUR = 3600_000;
export const DAY = 24 * HOUR;
export const TTL = {
  library: 6 * HOUR,
  manualSyncGap: 10 * 60_000,
  details: 30 * DAY,
  price: DAY,
  reviews: 7 * DAY,
  session: 30 * DAY,
  achievements: 6 * HOUR,
  fillRequeue: 10 * 60_000,
  metacritic: 30 * DAY,
  tags: 7 * DAY,
};
