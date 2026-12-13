import { DurableObject } from "cloudflare:workers";
import { nextSlot, type SlotState } from "./slots";

/**
 * 全站令牌桶，按名字各取一个实例：steam-store 管商店接口（按出口 IP 限流，很严），
 * steam-webapi 管带 key 的 Web API（按 key 计额度，宽松）。两边互不拖累。
 * 所有对 Steam 商店的请求先 reserve() 一个时间槽，返回要等多少毫秒。
 * 遇到 429/403 时 penalize() 把后面的槽整体往后推。
 */
export class SteamRateLimiter extends DurableObject {
  private state: SlotState | null = null;

  private async load(): Promise<SlotState> {
    if (!this.state) {
      this.state = (await this.ctx.storage.get<SlotState>("s")) ?? { nextFree: 0, penaltyUntil: 0 };
    }
    return this.state;
  }

  async reserve(minIntervalMs: number, count = 1): Promise<number> {
    const s = await this.load();
    const { wait, state } = nextSlot(s, Date.now(), minIntervalMs, count);
    this.state = state;
    await this.ctx.storage.put("s", state);
    return wait;
  }

  async penalize(ms: number): Promise<void> {
    const s = await this.load();
    const until = Date.now() + ms;
    this.state = { nextFree: Math.max(s.nextFree, until), penaltyUntil: Math.max(s.penaltyUntil, until) };
    await this.ctx.storage.put("s", this.state);
  }

  async status(): Promise<SlotState & { now: number }> {
    return { ...(await this.load()), now: Date.now() };
  }
}

export type LimiterName = "steam-store" | "steam-webapi";

export function limiter(env: { RATE_LIMITER: DurableObjectNamespace<SteamRateLimiter> }, name: LimiterName = "steam-store") {
  return env.RATE_LIMITER.get(env.RATE_LIMITER.idFromName(name));
}
