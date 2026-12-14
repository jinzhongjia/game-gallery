import { describe, expect, it } from "vitest";
import { buildLoginUrl, checkCallbackParams, isValidAssertion, parseClaimedId } from "../src/openid";
import {
  isAllowedImageUrl,
  parseAppDetails,
  parseOwnedGames,
  parsePlayerAchievements,
  parseReviewSummary,
  plainText,
  releaseYear,
} from "../src/steam";
import { nextSlot } from "../src/slots";
import { needsFill, type AppInfo } from "../src/db";
import { TTL } from "../src/env";

const ORIGIN = "https://gallery.example";

function steamCallback(over: Record<string, string> = {}) {
  const id = "https://steamcommunity.com/openid/id/76561197960287930";
  return new URLSearchParams({
    "openid.ns": "http://specs.openid.net/auth/2.0",
    "openid.mode": "id_res",
    "openid.op_endpoint": "https://steamcommunity.com/openid/login",
    "openid.claimed_id": id,
    "openid.identity": id,
    "openid.return_to": `${ORIGIN}/auth/callback?n=abc`,
    "openid.response_nonce": "2026-12-13T00:00:00Zxyz",
    "openid.assoc_handle": "1234567890",
    "openid.signed": "signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle",
    "openid.sig": "c2ln",
    ...over,
  });
}

describe("openid", () => {
  it("builds a login url that returns to us", () => {
    const u = new URL(buildLoginUrl(ORIGIN, "/auth/callback?n=abc"));
    expect(u.origin + u.pathname).toBe("https://steamcommunity.com/openid/login");
    expect(u.searchParams.get("openid.return_to")).toBe(`${ORIGIN}/auth/callback?n=abc`);
    expect(u.searchParams.get("openid.realm")).toBe(ORIGIN);
  });

  it("accepts a well-formed callback and switches mode for verification", () => {
    const r = checkCallbackParams(steamCallback(), `${ORIGIN}/auth/callback`);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.steamid).toBe("76561197960287930");
      expect(r.verifyBody.get("openid.mode")).toBe("check_authentication");
    }
  });

  it.each([
    ["openid.mode", "cancel", "mode"],
    ["openid.op_endpoint", "https://evil.example/openid/login", "op_endpoint"],
    ["openid.return_to", "https://evil.example/auth/callback", "return_to"],
    ["openid.claimed_id", "https://steamcommunity.com/openid/id/123", "identity"],
  ])("rejects a callback with bad %s", (k, v, reason) => {
    const r = checkCallbackParams(steamCallback({ [k]: v }), `${ORIGIN}/auth/callback`);
    expect(r).toEqual({ ok: false, reason });
  });

  it("parses claimed ids strictly", () => {
    expect(parseClaimedId("https://steamcommunity.com/openid/id/76561197960287930")).toBe("76561197960287930");
    expect(parseClaimedId("http://steamcommunity.com/openid/id/76561197960287930")).toBeNull();
    expect(parseClaimedId("https://steamcommunity.com/openid/id/7656119796028793x")).toBeNull();
  });

  it("reads is_valid from the key-value reply", () => {
    expect(isValidAssertion("ns:http://specs.openid.net/auth/2.0\nis_valid:true\n")).toBe(true);
    expect(isValidAssertion("ns:http://specs.openid.net/auth/2.0\nis_valid:false\n")).toBe(false);
  });
});

describe("steam parsers", () => {
  it("parses owned games, including a private library", () => {
    expect(parseOwnedGames({ response: {} })).toEqual({ visible: false, games: [] });
    const r = parseOwnedGames({
      response: {
        game_count: 2,
        games: [
          { appid: 620, name: "Portal 2", playtime_forever: 1200, playtime_2weeks: 30, rtime_last_played: 1700000000, img_icon_url: "abc" },
          { appid: 0, name: "bad" },
          { appid: 400, name: "Portal", rtime_last_played: 0 },
        ],
      },
    });
    expect(r.visible).toBe(true);
    expect(r.games.map((g) => g.appid)).toEqual([620, 400]);
    expect(r.games[0]).toMatchObject({ playtime: 1200, playtime_2weeks: 30, last_played_at: 1700000000000 });
    expect(r.games[1]).toMatchObject({ playtime: null, playtime_2weeks: 0, last_played_at: null, icon: null });
  });

  it("parses app details with the detail-page fields", () => {
    const d = parseAppDetails(
      {
        "620": {
          success: true,
          data: {
            name: "Portal 2",
            is_free: false,
            header_image: "https://shared.cloudflare.steamstatic.com/x/header.jpg",
            metacritic: { score: 95 },
            developers: ["Valve"],
            publishers: ["Valve"],
            genres: [{ id: "1", description: "动作" }, { id: "25", description: "冒险" }],
            release_date: { coming_soon: false, date: "2011 年 4 月 18 日" },
            short_description: "&quot;Portal 2&quot; <b>续作</b>&amp;更多",
            price_overview: { currency: "CNY", initial: 3700, final: 740, discount_percent: 80, final_formatted: "¥ 7.40" },
          },
        },
      },
      620,
    );
    expect(d).toMatchObject({
      ok: true,
      metacritic: 95,
      developers: ["Valve"],
      genres: ["动作", "冒险"],
      release_year: 2011,
      short_desc: '"Portal 2" 续作&更多',
      price: { currency: "CNY", initial: 3700, final: 740, discount: 80, formatted: "¥ 7.40" },
    });
    expect(parseAppDetails({ "1": { success: false } }, 1).ok).toBe(false);
  });

  it("reads release years from localized dates", () => {
    expect(releaseYear("17 Oct, 2018")).toBe(2018);
    expect(releaseYear("即将推出")).toBeNull();
    expect(releaseYear(undefined)).toBeNull();
    expect(plainText("a<br/>b &lt;c&gt;")).toBe("a b <c>");
  });

  it("parses review summaries", () => {
    expect(
      parseReviewSummary({
        success: 1,
        query_summary: { review_score: 9, review_score_desc: "好评如潮", total_positive: 90, total_negative: 10, total_reviews: 100 },
      }),
    ).toEqual({ score: 9, score_desc: "好评如潮", positive: 90, negative: 10, total: 100 });
    expect(parseReviewSummary({})).toBeNull();
  });

  it("counts achievements", () => {
    expect(
      parsePlayerAchievements({
        playerstats: { success: true, achievements: [{ achieved: 1 }, { achieved: 0 }, { achieved: 1 }] },
      }),
    ).toEqual({ has_stats: true, unlocked: 2, total: 3 });
    expect(parsePlayerAchievements({ playerstats: { success: false, error: "Requested app has no stats" } })).toEqual({
      has_stats: false,
      unlocked: null,
      total: null,
    });
  });

  it("only proxies Steam image hosts", () => {
    expect(isAllowedImageUrl("https://shared.cloudflare.steamstatic.com/a.jpg")).toBe(true);
    expect(isAllowedImageUrl("https://avatars.steamstatic.com/a.jpg")).toBe(true);
    expect(isAllowedImageUrl("http://shared.cloudflare.steamstatic.com/a.jpg")).toBe(false);
    expect(isAllowedImageUrl("https://steamstatic.com.evil.example/a.jpg")).toBe(false);
    expect(isAllowedImageUrl("https://user@cdn.steamstatic.com/a.jpg")).toBe(false);
    expect(isAllowedImageUrl("https://cdn.steamstatic.com:8443/a.jpg")).toBe(false);
    expect(isAllowedImageUrl("not a url")).toBe(false);
  });
});

describe("rate limit slots", () => {
  it("spaces requests and honours penalties", () => {
    let s = { nextFree: 0, penaltyUntil: 0 };
    let r = nextSlot(s, 1000, 1500);
    expect(r.wait).toBe(0);
    s = r.state;
    r = nextSlot(s, 1100, 1500, 2);
    expect(r.wait).toBe(1400);
    expect(r.state.nextFree).toBe(2500 + 3000);
    r = nextSlot({ nextFree: 0, penaltyUntil: 9000 }, 1000, 1500);
    expect(r.wait).toBe(8000);
  });
});

describe("needsFill", () => {
  const now = 10 * TTL.details;
  const fresh: AppInfo = {
    appid: 1, ok: 1, header_image: null, cover_image: null, hero_image: null, metacritic: null, metacritic_at: now, is_free: 0,
    developers: null, publishers: null, i18n_name: "Game", genres: null, release_year: null, short_desc: null,
    details_at: now, i18n_at: now, currency: "CNY", initial: 1, final: 1, discount: 0, formatted: "", price_at: now,
    score: 1, score_desc: "", positive: 1, negative: 0, total: 1, reviews_at: now,
  };
  it("asks for everything when nothing is cached", () => {
    expect(needsFill(undefined, now)).toEqual({ details: true, reviews: true });
  });
  it("skips fresh data and refreshes a stale price or missing i18n", () => {
    expect(needsFill(fresh, now)).toEqual({ details: false, reviews: false });
    expect(needsFill({ ...fresh, price_at: now - TTL.price - 1 }, now)).toEqual({ details: true, reviews: false });
    expect(needsFill({ ...fresh, i18n_at: null }, now)).toEqual({ details: true, reviews: false });
  });
  it("does not chase prices for free or delisted games", () => {
    expect(needsFill({ ...fresh, is_free: 1, price_at: null }, now).details).toBe(false);
    expect(needsFill({ ...fresh, ok: 0, price_at: null }, now).details).toBe(false);
  });
});

describe("i18n", () => {
  it("resolves locale from query, Accept-Language, and env fallback", async () => {
    const { parseLocale, localeFromAcceptLanguage, resolveLocale, joinGenres } = await import("../src/i18n");
    expect(parseLocale("zh-CN")).toBe("zh");
    expect(parseLocale("en-US")).toBe("en");
    expect(parseLocale("english")).toBe("en");
    expect(parseLocale("fr")).toBe(null);
    expect(localeFromAcceptLanguage("fr-FR,en-US;q=0.9,zh-CN;q=0.8")).toBe("en");
    expect(localeFromAcceptLanguage("zh-Hans-CN,en;q=0.8")).toBe("zh");
    const env = { DEFAULT_CC: "cn", STORE_LANG: "schinese" };
    expect(resolveLocale(new Request("https://x/api/library?lang=en"), new URL("https://x/api/library?lang=en"), env))
      .toEqual({ locale: "en", steamLang: "english", cc: "us" });
    expect(resolveLocale(new Request("https://x/api/library", { headers: { "accept-language": "en-US,en;q=0.9" } }), new URL("https://x/api/library"), env))
      .toEqual({ locale: "en", steamLang: "english", cc: "us" });
    expect(resolveLocale(new Request("https://x/api/library"), new URL("https://x/api/library"), env))
      .toEqual({ locale: "zh", steamLang: "schinese", cc: "cn" });
    expect(joinGenres(["Action", "Puzzle"], "english")).toBe("Action, Puzzle");
    expect(joinGenres(["动作", "解谜"], "schinese")).toBe("动作、解谜");
  });
});

describe("batch store items", () => {
  it("parses a sparse item and formats prices without Steam's string", async () => {
    const { parseStoreItems, formatPrice } = await import("../src/steam");
    expect(formatPrice(123456, "cn")).toBe("¥ 1,234.56");
    const [a, b] = parseStoreItems(
      {
        response: {
          store_items: [
            { id: 10, success: 1, is_free: false, best_purchase_option: { final_price_in_cents: "990", discount_pct: 0 } },
            { id: 20, success: 42 },
          ],
        },
      },
      "cn",
    );
    expect(a).toMatchObject({
      appid: 10, ok: true, header_image: null, release_year: null, tagids: [],
      price: { currency: "CNY", initial: 990, final: 990, discount: 0, formatted: "¥ 9.90" },
      reviews: { total: 0, positive: 0, negative: 0, score: null },
    });
    expect(b).toMatchObject({ appid: 20, ok: false, price: null, is_free: null });
  });
});
