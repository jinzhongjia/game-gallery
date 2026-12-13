/* 登录、同步、拉游戏库、详情、退出：和后端打交道的动作 */
import { api } from "./lib/api";
import { type Library, type Me, type Achievements, type Filter, mkGame, fields, clamp } from "./lib/game";
import { fontsReady } from "./lib/fonts";
import { forgetArt } from "./gallery/art";
import { loadImg } from "./gallery/images";
import * as st from "./store";

export async function doSync() {
  const r = await api<{ retry_after?: number }>("/api/sync", { method: "POST" });
  if (r.status === 429) { st.toast(`刚同步过，${Math.ceil(((r.j && r.j.retry_after) || 60) / 60)} 分钟后再试`); return false }
  if (!r.ok) { st.toast("Steam 暂时连不上，过一会儿再试"); return false }
  return true;
}

let started = false, pollT = 0, pollUntil = 0;
export async function loadLibrary(): Promise<void> {
  const r = await api<Library>("/api/library");
  if (r.status === 401) { st.setScreen("login"); return }
  if (!r.ok || !r.j) { st.setBootMsg("读取游戏库失败，刷新一下再试"); return }
  const L = r.j; st.setCc(L.cc || "cn");
  if (!L.synced) { if (await doSync()) return loadLibrary(); st.setBootMsg("还没能读到你的游戏库"); return }
  if (!L.visible) { st.setScreen("priv"); return }
  if (!started) {
    started = true;
    const G = L.games.map(mkGame).sort((x, y) => (y.h || 0) - (x.h || 0) || x.n.localeCompare(y.n)); G.forEach((g, i) => { g.i = i });
    st.setGames(G); st.refilter(); st.setPending(L.pending || 0);
    await fontsReady; st.setScreen("app");
  } else {
    const by = new Map(L.games.map(a => [a.appid, a])); let changed = false;
    for (const g of st.games) {
      const a = by.get(g.id); if (!a) continue; const was = g.loaded; Object.assign(g, fields(a));
      if (g.loaded !== was) { changed = true; forgetArt(g); st.gl()?.invalidate(g) }
    }
    if (changed) { if (st.filter() === "sale") applyFilter("sale"); st.bump() }
    st.setPending(L.pending || 0);
  }
  clearTimeout(pollT);
  if ((L.pending || 0) > 0 && Date.now() < pollUntil) pollT = window.setTimeout(function again() { if (document.hidden) { pollT = window.setTimeout(again, 6000); return } void loadLibrary() }, 6000);
}

export async function boot() {
  const q = new URLSearchParams(location.search);
  if (q.get("login_error")) { history.replaceState(null, "", "/"); st.setLoginErr(true) }
  const r = await api<Me>("/api/me");
  if (r.status === 401) { st.setScreen("login"); return }
  if (!r.ok || !r.j) { st.setBootMsg("服务暂时不可用，刷新一下再试"); return }
  st.setMe(r.j); pollUntil = Date.now() + 20 * 60000;
  if (!r.j.library) st.setBootMsg("第一次进来，正在从 Steam 读你的游戏库…");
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
  const r = await api<Achievements>("/api/achievements?appid=" + g.id); g.ach = r.ok && r.j ? r.j : { err: true, unlocked: 0, total: 0 }; st.bump();
}
export function openDetail(gi: number) {
  const g = st.games[gi]; if (!g) return;
  st.setDetailGi(gi); loadImg(g, x => { forgetArt(x); st.gl()?.invalidate(x); st.bump() }); void loadAch(gi);
}

export async function logout() { await api("/auth/logout", { method: "POST" }); location.href = "/" }
export async function deleteMe() {
  st.setMenuOpen(false);
  if (!confirm("删除后，你的登录、游戏库和成就记录都会从本站清掉，下次登录会重新同步。确定删除吗？")) return;
  const r = await api("/api/me", { method: "DELETE" }); if (r.ok) location.href = "/"; else st.toast("删除没有成功，再试一次");
}
export async function resync() { st.setMenuOpen(false); st.toast("正在同步…"); if (await doSync()) location.reload() }
export async function privRetry() { if (await doSync()) { st.setScreen("boot"); st.setBootMsg("正在重新读取…"); void loadLibrary() } }
