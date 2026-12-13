/* 封面图和头图：要显示时才拉；背景光晕取封面的主色 */
import type { Game } from "../lib/game";
import { cvs } from "./art";

export function loadImg(g: Game, onLoad: (g: Game) => void) {
  if (g.imgState) return;
  g.imgState = 1; let left = 0;
  const one = (u: string | null, ok: (im: HTMLImageElement) => boolean, set: (im: HTMLImageElement) => void) => {
    if (!u) return; left++;
    const im = new Image(); im.decoding = "async";
    im.onload = () => { if (im.naturalWidth >= 16 && ok(im)) { set(im); onLoad(g) } if (!--left) g.imgState = 2 };
    im.onerror = () => { if (!--left) g.imgState = 2 };
    im.src = u;
  };
  one(g.cover, im => im.naturalHeight > im.naturalWidth * 1.2, im => { g.imC = im });
  one(g.header, im => im.naturalWidth >= im.naturalHeight, im => { g.imH = im });
  if (!left) g.imgState = 2;
}

/* 16×16 取平均，越鲜艳的像素权重越大 */
export function glowOf(g: Game): string | null {
  if (g.glow !== undefined) return g.glow;
  const im = g.imC || g.imH; if (!im) return null;
  try {
    const c = cvs(16, 16), x = c.getContext("2d")!; x.drawImage(im, 0, 0, 16, 16);
    const d = x.getImageData(0, 0, 16, 16).data; let r = 0, gg = 0, b = 0, w = 0;
    for (let i = 0; i < d.length; i += 4) {
      const R = d[i]!, Gc = d[i + 1]!, B = d[i + 2]!, mx = Math.max(R, Gc, B), mn = Math.min(R, Gc, B), sat = mx ? (mx - mn) / mx : 0, k = .15 + sat * sat * (mx / 255);
      r += R * k; gg += Gc * k; b += B * k; w += k;
    }
    const f = (v: number) => Math.round(v / w); g.glow = `rgb(${f(r)} ${f(gg)} ${f(b)})`;
  } catch { g.glow = null }
  return g.glow;
}
export function setGlow(g: Game | null) { const c = g && glowOf(g); document.documentElement.style.setProperty("--glow", c || "#3b4252") }
