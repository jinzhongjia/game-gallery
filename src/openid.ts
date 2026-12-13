// Steam OpenID 2.0 登录。Steam 只返回 SteamID，没有昵称头像，需要再调 Web API。
export const STEAM_OPENID_ENDPOINT = "https://steamcommunity.com/openid/login";
const NS = "http://specs.openid.net/auth/2.0";
const IDENTIFIER_SELECT = "http://specs.openid.net/auth/2.0/identifier_select";
const CLAIMED_ID_RE = /^https:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/;

/** 生成跳转到 Steam 登录页的地址 */
export function buildLoginUrl(origin: string, returnPath = "/auth/callback"): string {
  const params = new URLSearchParams({
    "openid.ns": NS,
    "openid.mode": "checkid_setup",
    "openid.return_to": origin + returnPath,
    "openid.realm": origin,
    "openid.identity": IDENTIFIER_SELECT,
    "openid.claimed_id": IDENTIFIER_SELECT,
  });
  return `${STEAM_OPENID_ENDPOINT}?${params.toString()}`;
}

/** 从 claimed_id 里取 17 位 SteamID，不符合格式返回 null */
export function parseClaimedId(claimedId: string | null): string | null {
  if (!claimedId) return null;
  const m = CLAIMED_ID_RE.exec(claimedId);
  return m ? m[1]! : null;
}

export type CallbackCheck =
  | { ok: true; steamid: string; verifyBody: URLSearchParams }
  | { ok: false; reason: string };

/**
 * 回调参数的本地检查：模式、端点、return_to 必须是我们自己、claimed_id 格式。
 * 通过后还要把参数发回 Steam 做 check_authentication（见 verifyWithSteam）。
 */
export function checkCallbackParams(query: URLSearchParams, expectedReturnTo: string): CallbackCheck {
  if (query.get("openid.mode") !== "id_res") return { ok: false, reason: "mode" };
  if (query.get("openid.ns") !== NS) return { ok: false, reason: "ns" };
  if (query.get("openid.op_endpoint") !== STEAM_OPENID_ENDPOINT) return { ok: false, reason: "op_endpoint" };
  const returnTo = query.get("openid.return_to") ?? "";
  // return_to 可能带 Steam 加的参数，只比较到 query 之前
  if (returnTo.split("?")[0] !== expectedReturnTo) return { ok: false, reason: "return_to" };
  const claimed = query.get("openid.claimed_id");
  if (claimed !== query.get("openid.identity")) return { ok: false, reason: "identity" };
  const steamid = parseClaimedId(claimed);
  if (!steamid) return { ok: false, reason: "claimed_id" };

  const verifyBody = new URLSearchParams();
  for (const [k, v] of query) if (k.startsWith("openid.")) verifyBody.set(k, v);
  verifyBody.set("openid.mode", "check_authentication");
  return { ok: true, steamid, verifyBody };
}

/** 解析 check_authentication 的 key-value 响应 */
export function isValidAssertion(responseText: string): boolean {
  return responseText
    .split("\n")
    .map((l) => l.trim())
    .includes("is_valid:true");
}

export async function verifyWithSteam(verifyBody: URLSearchParams): Promise<boolean> {
  const res = await fetch(STEAM_OPENID_ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: verifyBody.toString(),
  });
  if (!res.ok) return false;
  return isValidAssertion(await res.text());
}
