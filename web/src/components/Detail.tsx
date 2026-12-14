import { For, Show, createEffect } from "solid-js";
import { tier, ago, hoursTxt, priceTxt, money, storeUrl, splitGenres } from "../lib/game";
import { tr } from "../lib/i18n";
import { caseCover } from "../gallery/art";
import * as st from "../store";

let lastFocus: Element | null = null;
export function closeDetail() {
  if (st.detailGi() < 0) return; st.setDetailGi(-1);
  const el = lastFocus as HTMLElement | null; if (el && el.focus) el.focus();
}

export function Detail() {
  let page!: HTMLElement, back!: HTMLButtonElement;
  const g = () => { st.tick(); const i = st.detailGi(); return i >= 0 ? st.games[i] ?? null : null };
  const on = () => st.detailGi() >= 0;
  createEffect((was: boolean) => {
    const now = on();
    if (now && !was) { lastFocus = document.activeElement; page.scrollTop = 0; back.focus() }
    return now;
  }, false);
  const hero = () => { const x = g(); if (!x) return ""; return x.imC ? x.imC.src : caseCover(x).toDataURL("image/png") };
  const t = () => tier(g()!);
  const ach = () => {
    const a = g()?.ach;
    if (!a) return { n: "…", w: 0, txt: tr().detail.achLoading };
    if (a.err || !a.has_stats) return { n: "—", w: 0, txt: a.err ? tr().detail.achErr : tr().detail.achNone };
    const pc = a.total ? Math.round(a.unlocked / a.total * 100) : 0;
    return { n: `${a.unlocked} / ${a.total}`, w: pc, txt: a.unlocked ? tr().detail.achDone(pc) : tr().detail.achZero };
  };
  return (
    <section class="page" id="detail" classList={{ on: on() }} aria-label={tr().detail.ariaLabel} aria-hidden={on() ? "false" : "true"} ref={page}>
      <div class="dw">
        <div class="dtop"><button class="back" id="dBack" ref={back} onClick={closeDetail}>{tr().detail.back}</button></div>
        <Show when={g()}>{gg => (<>
          <div class="hero">
            <img id="dImg" alt={tr().detail.coverAlt(gg().n)} src={hero()} />
            <div>
              <p class="eyebrow" id="dEyebrow">{[splitGenres(gg().gs).join(" / "), gg().y ? tr().detail.year(gg().y!) : ""].filter(Boolean).join(" · ")}</p>
              <h2 id="dName">{gg().n}</h2>
              <p class="dev" id="dDev">{tr().detail.devPub(gg().dev, gg().pub)}</p>
            </div>
          </div>
          <div class="sec"><h3 id="dPriceH">{tr().detail.storePriceHeader(st.cc())}</h3>
            <div class="prow">
              <div id="dPrice">
                {gg().p === null ? <span class="now">{gg().delisted ? tr().detail.delisted : gg().loaded ? tr().detail.noPrice : tr().detail.loading}</span>
                  : gg().p === 0 ? <span class="now">{tr().detail.freeToPlay}</span>
                  : <><span class="now">{priceTxt(gg())}</span><Show when={gg().d}><s class="was">{money(gg().o ?? 0, gg().pc)}</s><span class="off">-{gg().d}%</span></Show></>}
              </div>
              <button class="btn" id="dSteam" onClick={() => window.open(storeUrl(gg()), "_blank", "noopener")}>{tr().detail.viewOnSteam}</button>
            </div>
          </div>
          <div class="sec"><h3>{tr().detail.reviewsTitle}</h3>
            <div class="rv"><b id="dTier" class={t()[1]}>{t()[0]}</b><span id="dRevTxt">{gg().r === null ? "" : tr().detail.reviewsSummary(gg().r!, gg().rev, Math.round(gg().rev * gg().r! / 100))}</span></div>
            <div class="meter" aria-hidden="true"><i id="dRevBar" style={{ width: gg().r === null ? "0" : gg().r + "%" }} /></div>
            <p class="mc" id="dMc">{gg().m ? <><b style={{ background: gg().m! >= 75 ? "#7ad7a2" : gg().m! >= 50 ? "#e8c46e" : "#ff8a7a" }}>{gg().m}</b>{tr().detail.metacriticLabel}</> : gg().mp ? tr().detail.metacriticPending : tr().detail.metacriticNone}</p>
          </div>
          <div class="sec"><h3>{tr().detail.yourRecord}</h3>
            <div class="g4">
              <div><span>{tr().detail.totalPlaytime}</span><b id="dH">{hoursTxt(gg())}</b></div>
              <div><span>{tr().detail.lastTwoWeeks}</span><b id="dH2">{gg().two ? tr().game.hours(gg().two) : "0"}</b></div>
              <div><span>{tr().detail.recentPlayed}</span><b id="dLast">{gg().last === null && gg().h ? tr().detail.unknown : ago(gg().last)}</b></div>
              <div><span>{tr().detail.achievements}</span><b id="dAch">{ach().n}</b></div>
            </div>
            <div class="ach"><div class="meter" aria-hidden="true"><i id="dAchBar" style={{ width: ach().w + "%" }} /></div><span id="dAchTxt">{ach().txt}</span></div>
          </div>
          <div class="sec"><h3>{tr().detail.descTitle}</h3><p class="desc" id="dDesc">{gg().desc || (gg().loaded ? tr().detail.noDesc : tr().detail.loadingDesc)}</p></div>
          <div class="sec"><h3>{tr().detail.infoTitle}</h3><dl class="info" id="dInfo">
            <For each={([[tr().detail.developer, gg().dev], [tr().detail.publisher, gg().pub], [tr().detail.release, gg().y ? tr().detail.year(gg().y!) : ""], [tr().detail.genres, gg().gs], ["AppID", String(gg().id)]] as [string, string][]).filter(r => r[1])}>
              {([a, b]) => <><dt>{a}</dt><dd>{b}</dd></>}
            </For>
          </dl></div>
        </>)}</Show>
        <details class="sec src"><summary>{tr().detail.sourcesSummary}</summary>
          <ul>
            <For each={tr().detail.sources}>{line => <li>{line}</li>}</For>
          </ul>
        </details>
        <p class="foot">{tr().detail.footShort}</p>
      </div>
    </section>
  );
}
