export interface ApiResult<T> { status: number; ok: boolean; j: T | null }
export async function api<T = unknown>(path: string, opt?: RequestInit): Promise<ApiResult<T>> {
  try {
    const r = await fetch(path, { credentials: "same-origin", ...opt });
    let j: T | null = null; try { j = await r.json() as T } catch { /* 没有正文 */ }
    return { status: r.status, ok: r.ok, j };
  } catch { return { status: 0, ok: false, j: null } }
}
