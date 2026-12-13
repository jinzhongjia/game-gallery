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

/* 光盘印刷面要的两张图：只有切到“光盘”时才拉，宣传大图比封面大不少 */
export function loadDiscArt(g: Game, onLoad: (g: Game) => void) {
  if (g.discState) return;
  g.discState = 1; let left = 0;
  const one = (u: string | null, ok: (im: HTMLImageElement) => boolean, set: (im: HTMLImageElement) => void) => {
    if (!u) return; left++;
    const im = new Image(); im.decoding = "async";
    im.onload = () => { if (im.naturalWidth >= 16 && ok(im)) { set(im); onLoad(g) } if (!--left) g.discState = 2 };
    im.onerror = () => { if (!--left) g.discState = 2 };
    im.src = u;
  };
  one(g.hero, im => im.naturalWidth > im.naturalHeight * 1.4, im => { g.imHero = im });
  one(g.logo, im => !!(g.logoBox = trimBox(im)), im => { g.imLogo = im });
  if (!left) g.discState = 2;
}
/* logo.png 常带一圈透明边：缩小后找出不透明像素的范围，排版按这个范围算 */
function trimBox(im: HTMLImageElement): [number, number, number, number] | null {
  try {
    const k = Math.min(1, 256 / Math.max(im.naturalWidth, im.naturalHeight)), w = Math.max(1, Math.round(im.naturalWidth * k)), h = Math.max(1, Math.round(im.naturalHeight * k));
    const c = cvs(w, h), x = c.getContext("2d")!; x.drawImage(im, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data; let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) if (d[(y * w + xx) * 4 + 3]! > 24) { if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (y < y0) y0 = y; if (y > y1) y1 = y }
    if (x1 < 0) return null;
    return [x0 / k, y0 / k, (x1 - x0 + 1) / k, (y1 - y0 + 1) / k];
  } catch { return [0, 0, im.naturalWidth, im.naturalHeight] }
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
