import { Show } from "solid-js";
import { tier, ago, hoursTxt, priceTxt } from "../lib/game";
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
            <p class="meta" id="cMeta">{[g().g, g().y, g().h === null ? "" : !g().h ? "还没玩过" : g().last === null ? "" : "最近游玩 " + ago(g().last)].filter(Boolean).join(" · ")}</p>
            <dl class="stats">
              <div><dt>游玩时长</dt><dd id="cHours">{hoursTxt(g())}</dd></div>
              <div><dt>价格</dt><dd id="cPrice">{priceTxt(g())}<Show when={g().d}><small>-{g().d}%</small></Show></dd></div>
              <div><dt>好评率</dt><dd id="cRev" class={t()[1]} title={t()[0]}>{g().r === null ? "—" : g().r + "%"}</dd></div>
            </dl>
            <button class="more" id="cMore" onClick={() => openDetail(g().i)}>查看详情</button>
          </>
        );
      }}</Show>
    </section>
  );
}
