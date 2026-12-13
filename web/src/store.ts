/* 全站状态：Solid 信号。游戏数组本身不做成响应式（上千个对象），数据变了就让 tick 加一 */
import { createSignal, createMemo, batch } from "solid-js";
import { type Game, type Me, type Filter, type Skin, type Lay, FILTERS } from "./lib/game";
import type { Gallery } from "./gallery/scene";

export type Screen = "boot" | "login" | "priv" | "app";
export const [screen, setScreen] = createSignal<Screen>("boot");
export const [bootMsg, setBootMsg] = createSignal("正在打开你的陈列馆…");
export const [loginErr, setLoginErr] = createSignal(false);
export const [me, setMe] = createSignal<Me | null>(null);
export const [cc, setCc] = createSignal("cn");
export const [pending, setPending] = createSignal(0);

export let games: Game[] = [];
export function setGames(g: Game[]) { games = g; bump() }
export const [tick, setTick] = createSignal(0);
export const bump = () => setTick(t => t + 1);

export const [filter, setFilter] = createSignal<Filter>("all");
export const [skin, setSkin] = createSignal<Skin>("cart");
export const [lay, setLay] = createSignal<Lay>("row");
/* 筛选后的列表：存的是 games 的下标。只有筛选或游戏列表变了才重算（打折筛选在数据刷新时会重算） */
const [listKey, setListKey] = createSignal(0);
export const refilter = () => setListKey(k => k + 1);
export const list = createMemo(() => { listKey(); const f = FILTERS[filter()]; return games.filter(f).map(g => g.i) });
export const [cur, setCur] = createSignal(0);
export const curGame = () => { tick(); const F = list(); return F.length ? games[F[Math.min(cur(), F.length - 1)]!]! : null };

export const [gl, setGl] = createSignal<Gallery | null>(null);
export const [glState, setGlState] = createSignal<"wait" | "on" | "off">("wait");
export const [insp, setInsp] = createSignal(false);
export const [lidOpen, setLidOpen] = createSignal(false);
export const [hint, setHint] = createSignal<{ text: string; on: boolean }>({ text: "左右拖动浏览 · 点中间那款拿近看", on: true });
let hintT = 0;
export function showHint(text: string | null, ms = 6000) {
  clearTimeout(hintT);
  if (text === null) { setHint(h => ({ ...h, on: false })); return }
  setHint({ text, on: true }); hintT = window.setTimeout(() => setHint(h => ({ ...h, on: false })), ms);
}

export const [detailGi, setDetailGi] = createSignal(-1);
export const [shareOpen, setShareOpen] = createSignal(false);
export const [menuOpen, setMenuOpen] = createSignal(false);

const [toastMsg, setToastMsg] = createSignal<{ text: string; on: boolean }>({ text: "", on: false });
export { toastMsg };
let toastT = 0;
export function toast(text: string) { clearTimeout(toastT); setToastMsg({ text, on: true }); toastT = window.setTimeout(() => setToastMsg(t => ({ ...t, on: false })), 2600) }

export { batch };
