/* 登录、同步、拉游戏库、详情、退出：和后端打交道的动作 */
import { api } from "./lib/api";
import { type Library, type Me, type Achievements, type Filter, mkGame, fields, clamp } from "./lib/game";
import { type Locale, locale, setLocale, tr } from "./lib/i18n";
import { fontsReady } from "./lib/fonts";
import { forgetArt } from "./gallery/art";
import { loadImg } from "./gallery/images";
import * as st from "./store";

export async function doSync() {
  const r = await api<{ retry_after?: number }>(`/api/sync?lang=${locale()}`, { method: "POST" });
  if (r.status === 429) { st.toast(tr().actions.syncTooSoon(Math.ceil(((r.j && r.j.retry_after) || 60) / 60))); return false }
  if (!r.ok) { st.toast(tr().actions.steamUnavailable); return false }
  return true;
}

let started = false, pollT = 0, pollUntil = 0, loadSeq = 0;
export async function loadLibrary(): Promise<void> {
  const seq = ++loadSeq;
  const reqLang = locale();
  const r = await api<Library>(`/api/library?lang=${reqLang}`);
  if (seq !== loadSeq) return;
  if (r.status === 401) { st.setScreen("login"); return }
  if (!r.ok || !r.j) { st.setBootKey("loadFailed"); return }
  const L = r.j; st.setCc(L.cc || (reqLang === "en" ? "us" : "cn"));
  if (!L.synced) { if (await doSync()) return loadLibrary(); st.setBootKey("notLoaded"); return }
  if (!L.visible) { st.setScreen("priv"); return }
  if (!started) {
    started = true;
    const G = L.games.map(mkGame).sort((x, y) => (y.h || 0) - (x.h || 0) || x.n.localeCompare(y.n)); G.forEach((g, i) => { g.i = i });
    st.setGames(G); st.refilter(); st.setPending(L.pending || 0);
    await fontsReady; st.setScreen("app");
  } else {
    const by = new Map(L.games.map(a => [a.appid, a])); let changed = false;
    for (const g of st.games) {
      const a = by.get(g.id); if (!a) continue;
      const next = fields(a);
      const diff = g.loaded !== next.loaded || g.n !== next.n || g.gs !== next.gs || g.desc !== next.desc
        || g.pf !== next.pf || g.p !== next.p || g.d !== next.d || g.rd !== next.rd || g.r !== next.r;
      Object.assign(g, next);
      if (diff) { changed = true; forgetArt(g); st.gl()?.invalidate(g) }
    }
    if (changed) { if (st.filter() === "sale") applyFilter("sale"); st.bump() }
    st.setPending(L.pending || 0);
  }
  clearTimeout(pollT);
  if ((L.pending || 0) > 0 && Date.now() < pollUntil) pollT = window.setTimeout(function again() { if (document.hidden) { pollT = window.setTimeout(again, 6000); return } void loadLibrary() }, 6000);
}

export function switchLocale(next: Locale) {
  if (next === locale()) return;
  setLocale(next);
  clearTimeout(pollT);
  pollUntil = Date.now() + 20 * 60000;
  st.gl()?.refreshLocale();
  if (started) void loadLibrary();
}

export async function boot() {
  const q = new URLSearchParams(location.search);
  if (q.get("login_error")) { history.replaceState(null, "", "/"); st.setLoginErr(true) }
  const r = await api<Me>("/api/me");
  if (r.status === 401) { st.setScreen("login"); return }
  if (!r.ok || !r.j) { st.setBootKey("serviceDown"); return }
  st.setMe(r.j); pollUntil = Date.now() + 20 * 60000;
  if (!r.j.library) st.setBootKey("firstSync");
  await loadLibrary();
}

/* 换筛选：当前这款还在列表里就停在它上面 */
export function applyFilter(v: Filter) {
  const F0 = st.list(), curGi = F0.length ? F0[clamp(st.cur(), 0, F0.length - 1)] : -1;
  st.setFilter(v); st.refilter(); const F = st.list(), keep = curGi === undefined ? -1 : F.indexOf(curGi), c = keep >= 0 ? keep : 0;
  st.setCur(c); st.gl()?.setList(F, c);
}

export async function loadAch(gi: number) {
  const g = st.games[gi]; if (!g || (g.ach && !g.ach.err)) return;
  const r = await api<Achievements>("/api/achievements?appid=" + g.id); g.ach = r.ok && r.j ? r.j : { err: true, unlocked: 0, total: 0 };
  st.gl()?.refreshManual(g);
  st.bump();
}
export function openDetail(gi: number) {
  const g = st.games[gi]; if (!g) return;
  st.setDetailGi(gi); loadImg(g, x => { forgetArt(x); st.gl()?.invalidate(x); st.bump() }); void loadAch(gi);
}

export async function logout() { await api("/auth/logout", { method: "POST" }); location.href = "/" }
export async function deleteMe() {
  st.setMenuOpen(false);
  if (!confirm(tr().actions.deleteConfirm)) return;
  const r = await api("/api/me", { method: "DELETE" }); if (r.ok) location.href = "/"; else st.toast(tr().actions.deleteFailed);
}
export async function resync() { st.setMenuOpen(false); st.toast(tr().actions.syncing); if (await doSync()) location.reload() }
export async function privRetry() { if (await doSync()) { st.setScreen("boot"); st.setBootKey("reloading"); void loadLibrary() } }
