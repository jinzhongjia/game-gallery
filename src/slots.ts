// 令牌桶的纯计算部分，单独放一个文件方便测试
export interface SlotState {
  nextFree: number; // 下一个可用时间槽（毫秒时间戳）
  penaltyUntil: number; // 被限流后的冷却截止时间
}

/**
 * 预订 count 个连续时间槽，槽之间间隔 minIntervalMs。
 * 返回第一个槽要等的毫秒数；调用方用完第一个槽后，每隔 minIntervalMs 用下一个。
 */
export function nextSlot(
  s: SlotState,
  now: number,
  minIntervalMs: number,
  count = 1,
): { wait: number; state: SlotState } {
  const start = Math.max(now, s.nextFree, s.penaltyUntil);
  return {
    wait: start - now,
    state: { nextFree: start + minIntervalMs * Math.max(1, count), penaltyUntil: s.penaltyUntil },
  };
}
