import { For, Show, onCleanup, onMount } from "solid-js";
import type { Lay } from "../lib/game";
import { tr } from "../lib/i18n";
import { Gallery } from "../gallery/scene";
import { setGlow } from "../gallery/images";
import { thumb } from "../gallery/art";
import * as st from "../store";
import { loadAch, openDetail } from "../actions";

const LAYS: [Lay, "layRow" | "layRing" | "layDomino", string][] = [
  ["row", "layRow", '<rect x="2" y="8" width="5" height="9" rx="1" opacity=".55"/><rect x="9.5" y="5.5" width="5" height="13" rx="1"/><rect x="17" y="8" width="5" height="9" rx="1" opacity=".55"/>'],
  ["ring", "layRing", '<ellipse cx="12" cy="13" rx="9" ry="4.5" fill="none" stroke="currentColor" stroke-width="1.4" opacity=".55"/><rect x="9.5" y="9" width="5" height="9" rx="1"/><rect x="3" y="7.5" width="3" height="6" rx=".8" opacity=".55"/><rect x="18" y="7.5" width="3" height="6" rx=".8" opacity=".55"/>'],
  ["domino", "layDomino", '<rect x="3" y="11" width="3" height="10" rx=".8" transform="rotate(-48 6 21)" opacity=".55"/><rect x="7" y="11" width="3" height="10" rx=".8" transform="rotate(-48 10 21)" opacity=".55"/><rect x="12" y="6" width="3.2" height="13" rx=".8"/><rect x="17" y="8" width="3" height="12" rx=".8" opacity=".55"/>'],
];

/* 没有 WebGL 时的封面墙 */
function Grid() {
  return (
    <div class="gridv" id="gridv">
      <Show when={st.list().length} fallback={<p class="nogl">{tr().stage.emptyFilter}</p>}>
        <For each={st.list()}>{gi => {
          const g = st.games[gi]!;
          return (
            <button data-gi={gi} onClick={() => { st.setCur(st.list().indexOf(gi)); openDetail(gi) }}>
              <img alt="" loading="lazy" src={(st.tick(), g.cover || thumb(g))} onError={e => { const im = e.currentTarget; if (im.dataset.fb) return; im.dataset.fb = "1"; im.src = thumb(g) }} />
              <span>{g.n}</span>
            </button>
          );
        }}</For>
      </Show>
    </div>
  );
}

export function Stage() {
  let stage!: HTMLElement, canvas!: HTMLCanvasElement;
  const off = () => st.glState() === "off";
  onMount(() => {
    const gal = Gallery.create(canvas, st.games, {
      onCur: c => st.setCur(c),
      onInspect: on => { st.setInsp(on); if (on && st.skin() === "case") { const gi = curGi(); if (gi !== undefined) void loadAch(gi) } },
      onOpen: v => st.setLidOpen(v),
      onImage: g => { if (g === st.curGame()) setGlow(g); st.bump() },
      onLost: () => st.toast(tr().stage.webglLost),
      owner: () => st.me()?.persona ?? null,
    });
    if (!gal) { st.setGlState("off"); return }
    gal.setSkin(st.skin()); gal.setLayout(st.lay()); gal.setList(st.list(), st.cur());
    st.setGl(gal); st.setGlState("on");
    const resize = () => gal.resize(stage.clientWidth, stage.clientHeight);
    resize(); window.addEventListener("resize", resize);
    const ro = window.ResizeObserver ? new ResizeObserver(resize) : null; ro?.observe(stage);
    onCleanup(() => { window.removeEventListener("resize", resize); ro?.disconnect(); gal.dispose(); st.setGl(null) });
  });
  const onKey = (e: KeyboardEvent) => {
    const gal = st.gl(); if (!gal || !st.list().length) return;
    if (e.key === "ArrowRight") { e.preventDefault(); gal.step(1) }
    else if (e.key === "ArrowLeft") { e.preventDefault(); gal.step(-1) }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (st.insp()) openDetail(st.list()[st.cur()]!); else gal.enterInspect() }
  };
  const curGi = () => st.list()[st.cur()];
  return (
    <>
      <Show when={off()}><p class="nogl" id="nogl">{tr().stage.noWebgl}</p></Show>
      <main ref={stage} class="stage" classList={{ insp: st.insp() }} style={off() ? { height: "auto" } : undefined} tabindex="0" onKeyDown={onKey}
        aria-label={tr().stage.ariaLabel}>
        <canvas id="gl" ref={canvas} aria-hidden="true" hidden={off()} />
        <Show when={off()}><Grid /></Show>
        <Show when={!off() && st.glState() === "on" && !st.list().length}>
          <div class="empty" id="empty">{st.games.length ? tr().stage.emptyFilter : tr().stage.emptyLib}</div>
        </Show>
        <Show when={!off()}>
          <button class="nav prev" id="prev" aria-label={tr().stage.prevAria} onClick={() => st.gl()?.step(-1)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg></button>
          <button class="nav next" id="next" aria-label={tr().stage.nextAria} onClick={() => st.gl()?.step(1)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg></button>
          <div class="pill lay" id="lay" role="group" aria-label={tr().stage.layoutGroup}>
            <For each={LAYS}>{([v, key, icon]) => (
              <button data-v={v} aria-pressed={st.lay() === v} onClick={() => { st.setLay(v); st.gl()?.setLayout(v) }}>
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" innerHTML={icon} />{tr().stage[key]}
              </button>
            )}</For>
          </div>
          <Show when={st.insp()}>
            <div class="pill ibar" id="ibar">
              <Show when={st.skin() === "case"}><button id="iOpen" onClick={() => st.gl()?.setOpen(!st.lidOpen())}>{st.lidOpen() ? tr().stage.closeCase : tr().stage.openCase}</button></Show>
              <Show when={st.skin() === "disc"}><button id="iFlip" onClick={() => st.gl()?.flip()}>{tr().stage.flipDisc}</button></Show>
              <button class="pri" id="iMore" onClick={() => { const gi = curGi(); if (gi !== undefined) openDetail(gi) }}>{tr().stage.details}</button>
              <button id="iBack" onClick={() => st.gl()?.exitInspect()}>{tr().stage.putBack}</button>
            </div>
          </Show>
        </Show>
      </main>
    </>
  );
}
