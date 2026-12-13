import { createEffect, createSignal } from "solid-js";
import { drawShare } from "../share";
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
  createEffect(() => { if (st.shareOpen()) { hours(); value(); close.focus(); void draw() } });
  return (
    <div class="ov" id="ovShare" ref={ov} classList={{ on: st.shareOpen() }} onClick={e => { if (e.target === ov) st.setShareOpen(false) }}>
      <div class="sheet" role="dialog" aria-modal="true" aria-label="分享图">
        <div class="sh"><b>分享图</b><button id="shClose" ref={close} onClick={() => st.setShareOpen(false)}>关闭</button></div>
        <div class="opts">
          <label><input type="checkbox" id="oH" checked={hours()} onChange={e => setHours(e.currentTarget.checked)} /> 显示游玩时长</label>
          <label><input type="checkbox" id="oV" checked={value()} onChange={e => setValue(e.currentTarget.checked)} /> 显示总价值</label>
        </div>
        <div id="shot">{img() ? <img alt="分享图预览" src={img()} /> : <p class="note">正在画…</p>}</div>
        <p class="note">长按或右键图片保存。</p>
      </div>
    </div>
  );
}
