import { Show } from "solid-js";
import { tier, ago, hoursTxt, priceTxt } from "../lib/game";
import { tr } from "../lib/i18n";
import { curGame, cur, list } from "../store";
import { openDetail } from "../actions";

export function Caption() {
  const pad = (v: number) => String(v).padStart(2, "0");
  return (
    <section class="cap" id="cap" aria-live="polite" style={{ visibility: list().length ? "visible" : "hidden" }}>
      <Show when={curGame()}>{g => {
        const t = () => tier(g());
        return (
          <>
            <p class="idx" id="cIdx">{pad(Math.min(cur(), list().length - 1) + 1) + " / " + pad(list().length)}</p>
            <h2 id="cTitle">{g().n}</h2>
            <p class="meta" id="cMeta">{[g().g, g().y, g().h === null ? "" : !g().h ? tr().cap.neverPlayed : g().last === null ? "" : tr().cap.lastPlayed(ago(g().last))].filter(Boolean).join(" · ")}</p>
            <dl class="stats">
              <div><dt>{tr().cap.playtime}</dt><dd id="cHours">{hoursTxt(g())}</dd></div>
              <div><dt>{tr().cap.price}</dt><dd id="cPrice">{priceTxt(g())}<Show when={g().d}><small>-{g().d}%</small></Show></dd></div>
              <div><dt>{tr().cap.rating}</dt><dd id="cRev" class={t()[1]} title={t()[0]}>{g().r === null ? "—" : g().r + "%"}</dd></div>
            </dl>
            <button class="more" id="cMore" onClick={() => openDetail(g().i)}>{tr().cap.details}</button>
          </>
        );
      }}</Show>
    </section>
  );
}
