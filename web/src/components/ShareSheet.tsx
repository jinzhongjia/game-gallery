import { createEffect, createSignal } from "solid-js";
import { drawShare } from "../share";
import { locale, tr } from "../lib/i18n";
import * as st from "../store";

export function ShareSheet() {
  let close!: HTMLButtonElement, ov!: HTMLDivElement;
  const [hours, setHours] = createSignal(true), [value, setValue] = createSignal(true), [img, setImg] = createSignal("");
  let seq = 0;
  async function draw() {
    const n = ++seq; setImg("");
    try { await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 800))]) } catch { /* 字体没好也照样画 */ }
    if (n !== seq) return;
    setImg(drawShare({ me: st.me(), games: st.games, cur: st.curGame(), glCanvas: st.gl()?.canvasEl() ?? null, hours: hours(), value: value() }));
  }
  createEffect(() => { if (st.shareOpen()) { locale(); st.tick(); hours(); value(); close.focus(); void draw() } });
  return (
    <div class="ov" id="ovShare" ref={ov} classList={{ on: st.shareOpen() }} onClick={e => { if (e.target === ov) st.setShareOpen(false) }}>
      <div class="sheet" role="dialog" aria-modal="true" aria-label={tr().share.title}>
        <div class="sh"><b>{tr().share.title}</b><button id="shClose" ref={close} onClick={() => st.setShareOpen(false)}>{tr().share.close}</button></div>
        <div class="opts">
          <label><input type="checkbox" id="oH" checked={hours()} onChange={e => setHours(e.currentTarget.checked)} /> {tr().share.showHours}</label>
          <label><input type="checkbox" id="oV" checked={value()} onChange={e => setValue(e.currentTarget.checked)} /> {tr().share.showValue}</label>
        </div>
        <div id="shot">{img() ? <img alt={tr().share.previewAlt} src={img()} /> : <p class="note">{tr().share.drawing}</p>}</div>
        <p class="note">{tr().share.saveNote}</p>
      </div>
    </div>
  );
}
