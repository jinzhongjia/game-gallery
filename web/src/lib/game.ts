/* /api/library 返回的一款游戏，以及展厅里用到的字段 */
import { bcp47, locale, reviewTierName, tr } from "./i18n";

export interface ApiPrice { currency: string; initial: number; final: number; discount: number; formatted: string }
export interface ApiReviews { score: number; score_desc: string; positive: number; negative: number; total: number }
export interface ApiGame {
  appid: number; name: string; playtime: number | null; playtime_2weeks?: number; last_played_at?: number | null;
  cover?: string | null; header?: string | null; hero?: string | null; logo?: string | null; loaded: boolean; delisted?: boolean; is_free?: boolean | null;
  price?: ApiPrice | null; metacritic?: number | null; metacritic_pending?: boolean; reviews?: ApiReviews | null; developers?: string | null;
  publishers?: string | null; genres?: string | null; release_year?: number | null; short_desc?: string | null;
}
export interface Library { synced: boolean; visible?: boolean; lang?: string; cc?: string; pending?: number; games: ApiGame[] }
export interface Me { steamid: string; persona?: string; avatar?: string; library?: { visible: boolean } | null }
export interface Achievements { has_stats?: boolean; unlocked: number; total: number; err?: boolean }

export interface Game {
  i: number; k: number; hu: number; pat: number; f: number; shell: string;
  n: string; id: number; h: number | null; two: number; last: number | null;
  p: number | null; o: number | null; d: number; pf: string | null; pc: string | null;
  r: number | null; rd: string | null; rs: number | null; rev: number;
  m: number | null; mp: boolean; y: number | null; g: string; gs: string; dev: string; pub: string; desc: string;
  cover: string | null; header: string | null; hero: string | null; logo: string | null; loaded: boolean; delisted: boolean;
  ach: Achievements | null; imC: HTMLImageElement | null; imH: HTMLImageElement | null; glow: string | null | undefined; imgState: number;
  /* 光盘印刷面：宣传大图、logo 和 logo 去掉透明边后的范围 */
  imHero: HTMLImageElement | null; imLogo: HTMLImageElement | null; logoBox: [number, number, number, number] | null; discState: number;
}

const SHELLS = ["#26282c", "#2f3237", "#e3dfd5", "#353d48", "#26282c"];
const hash = (s: string) => { let k = 0; for (const c of s) k = (k * 31 + c.charCodeAt(0)) >>> 0; return k };
const DAY_S = 86400;

export const splitGenres = (gs: string) => gs ? gs.split(/\s*[、,]\s*/).filter(Boolean) : [];

export function fields(a: ApiGame) {
  const pr = a.price, rv = a.reviews, pt = a.playtime;
  const gList = splitGenres(a.genres || "");
  return {
    n: a.name, id: a.appid, h: pt === null ? null : Math.round(pt / 6) / 10, two: Math.round((a.playtime_2weeks || 0) / 6) / 10,
    last: a.last_played_at ? Math.max(0, Math.floor((Date.now() - a.last_played_at) / 1000 / DAY_S)) : null,
    p: pr ? pr.final / 100 : a.is_free ? 0 : null, o: pr ? pr.initial / 100 : null, d: pr ? pr.discount : 0, pf: pr ? pr.formatted : null, pc: pr ? pr.currency : null,
    r: rv && rv.total ? Math.round(rv.positive / rv.total * 100) : null, rd: rv ? rv.score_desc : null, rs: rv ? rv.score : null, rev: rv ? rv.total : 0,
    m: a.metacritic ?? null, mp: !!a.metacritic_pending && a.metacritic == null, y: a.release_year ?? null, g: gList[0] || "", gs: a.genres || "", dev: a.developers || "", pub: a.publishers || "", desc: a.short_desc || "",
    cover: a.cover ?? null, header: a.header ?? null, hero: a.hero ?? null, logo: a.logo ?? null, loaded: a.loaded, delisted: !!a.delisted,
  };
}
export function mkGame(a: ApiGame): Game {
  const k = hash(a.name + "#" + a.appid);
  return { i: 0, k, hu: k % 360, pat: k % 6, f: (k >>> 4) % 4, shell: SHELLS[(k >>> 2) % 5]!, ach: null, imC: null, imH: null, glow: undefined, imgState: 0, imHero: null, imLogo: null, logoBox: null, discState: 0, ...fields(a) };
}

export const money = (v: number, cur?: string | null) => {
  const defCur = locale() === "zh" ? "CNY" : "USD";
  try { return new Intl.NumberFormat(bcp47(), { style: "currency", currency: cur || defCur, maximumFractionDigits: v % 1 ? 2 : 0 }).format(v) } catch { return String(v) }
};
export const priceTxt = (g: Game) => g.p === null ? (g.delisted ? tr().game.delistedShort : "—") : g.p === 0 ? tr().game.free : (g.pf || money(g.p, g.pc));
/* 评测等级用 Steam 自己的说法（未抓到当前语言时按评分档位兜底），颜色按好评率 */
export type Tone = "good" | "mid" | "bad";
export const tier = (g: Game): [string, Tone] => {
  if (g.r === null) return [g.loaded ? tr().game.noReviews : tr().game.loading, "mid"];
  const c: Tone = g.r >= 70 ? "good" : g.r >= 40 ? "mid" : "bad";
  return [g.rd || reviewTierName(g.rs) || tr().game.positivePct(g.r), c];
};
export const hoursTxt = (g: Game) => g.h === null ? tr().game.private : g.h === 0 ? "—" : g.h < 1 ? tr().game.underOneHour : tr().game.hours(g.h);
export const metaLine = (g: Game) => [g.g, g.y].filter(Boolean).join("  ·  ");
export const ago = (d: number | null) => d === null ? tr().game.neverPlayed : d === 0 ? tr().game.today : d < 7 ? tr().game.daysAgo(d) : d < 30 ? tr().game.weeksAgo(Math.round(d / 7)) : d < 365 ? tr().game.monthsAgo(Math.round(d / 30)) : tr().game.yearsAgo(Math.round(d / 365));
export const storeUrl = (g: Game) => `https://store.steampowered.com/app/${g.id}/`;
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const sm = (t: number) => t * t * (3 - 2 * t);
export const ease = (t: number) => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
export const mod = (a: number, n: number) => ((a % n) + n) % n;

export type Filter = "all" | "played" | "sealed" | "sale";
export const FILTERS: Record<Filter, (g: Game) => boolean> = { all: () => true, played: g => (g.h ?? 0) > 0, sealed: g => g.h === 0, sale: g => g.d > 0 };
export type Skin = "cart" | "disc" | "case";
export type Lay = "row" | "ring" | "domino";
