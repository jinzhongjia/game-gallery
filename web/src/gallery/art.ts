/* 封面和印刷面：全部用 canvas 现画 */
import { type Game, metaLine, priceTxt, tier, storeUrl, hoursTxt, ago } from "../lib/game";
import { tr } from "../lib/i18n";
import { qrMatrix } from "../lib/qr";

type Ctx = CanvasRenderingContext2D;
type Img = HTMLImageElement;
export const UI = 'Inter,"Noto Sans SC",system-ui,sans-serif';
export const FONTS = [
  { f: '"Archivo Black","Noto Sans SC",sans-serif', w: 400 }, { f: '"Cinzel","Noto Sans SC",serif', w: 700 },
  { f: '"DM Serif Display","Noto Sans SC",serif', w: 400 }, { f: '"Space Grotesk","Noto Sans SC",sans-serif', w: 700 },
];
type Font = (typeof FONTS)[number];
const font = (g: Game) => FONTS[g.f]!;

export function rng(k: number) { let s = k || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 } }
export function cvs(w: number, h: number) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c }
const ctx = (c: HTMLCanvasElement) => c.getContext("2d") as Ctx;
export function rr(x: Ctx, X: number, Y: number, W: number, H: number, R: number) {
  x.beginPath(); x.moveTo(X + R, Y); x.arcTo(X + W, Y, X + W, Y + H, R); x.arcTo(X + W, Y + H, X, Y + H, R); x.arcTo(X, Y + H, X, Y, R); x.arcTo(X, Y, X + W, Y, R); x.closePath();
}
function wrapChars(x: Ctx, s: string, w: number) {
  const out: string[] = []; let line = "";
  for (const ch of s) { if (x.measureText(line + ch).width > w && line) { out.push(line); line = ch.trim() ? ch : "" } else line += ch }
  if (line) out.push(line); return out;
}
/* 英文按词换行，中文或超长词退回按字换行 */
function wrapText(x: Ctx, s: string, w: number) {
  if (!/\s/.test(s)) return wrapChars(x, s, w);
  const out: string[] = []; let line = "";
  for (const word of s.split(/\s+/)) {
    if (!word) continue;
    const t = line ? line + " " + word : word;
    if (x.measureText(t).width <= w) { line = t; continue }
    if (line) { out.push(line); line = "" }
    if (x.measureText(word).width <= w) { line = word; continue }
    const parts = wrapChars(x, word, w);
    out.push(...parts.slice(0, -1));
    line = parts[parts.length - 1] || "";
  }
  if (line) out.push(line); return out;
}
function fitTitle(x: Ctx, text: string, fam: Font, maxW: number, maxLines: number, start: number, min: number) {
  for (let s = start; s >= min; s -= 2) {
    x.font = `${fam.w} ${s}px ${fam.f}`; const lines: string[] = []; let line = "", ok = true;
    for (const w of text.split(" ")) {
      const t = line ? line + " " + w : w;
      if (x.measureText(t).width <= maxW) line = t;
      else { if (x.measureText(w).width > maxW) { ok = false; break } if (line) lines.push(line); line = w }
    }
    if (line) lines.push(line);
    if (ok && lines.length <= maxLines) return { s, lines };
  }
  x.font = `${fam.w} ${min}px ${fam.f}`; return { s: min, lines: wrapChars(x, text, maxW).slice(0, maxLines) };
}
function drawImg(x: Ctx, img: CanvasImageSource & { naturalWidth: number; naturalHeight: number }, X: number, Y: number, W: number, H: number) {
  const s = Math.max(W / img.naturalWidth, H / img.naturalHeight), w = img.naturalWidth * s, h = img.naturalHeight * s;
  x.drawImage(img, X + (W - w) / 2, Y + (H - h) / 2, w, h);
}
/* 先把图缩成很小再拉大，等于一层模糊，各浏览器都支持 */
function blurFill(x: Ctx, img: Img, X: number, Y: number, W: number, H: number) {
  const t = cvs(24, 24); drawImg(ctx(t), img, 0, 0, 24, 24);
  x.save(); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "high"; x.drawImage(t, X - W * .1, Y - H * .1, W * 1.2, H * 1.2);
  x.fillStyle = "rgba(0,0,0,.35)"; x.fillRect(X, Y, W, H); x.restore();
}
function drawFit(x: Ctx, img: Img, X: number, Y: number, W: number, H: number) {
  const s = Math.min(W / img.naturalWidth, H / img.naturalHeight), w = img.naturalWidth * s, h = img.naturalHeight * s;
  x.drawImage(img, X + (W - w) / 2, Y + (H - h) / 2, w, h);
}
/* 封面怎么画：竖的地方（光盘盒、光盘）用竖版封面铺满；横的地方（卡带标签）用带游戏名的横版头图，完整放进去，上下空白用它自己的模糊底补上 */
function pickImg(g: Game, W: number, H: number): ["fill" | "fit", Img] | null {
  if (H >= W * .95 && g.imC) return ["fill", g.imC];
  if (g.imH) return ["fit", g.imH];
  if (g.imC) return ["fit", g.imC];
  return null;
}
const hasArt = (g: Game, W: number, H: number) => !!pickImg(g, W, H);
function art(x: Ctx, g: Game, W: number, H: number) {
  const p = pickImg(g, W, H);
  if (!p) { artBase(x, g, W, H); return }
  if (p[0] === "fill") { drawImg(x, p[1], 0, 0, W, H); return }
  blurFill(x, p[1], 0, 0, W, H); x.save(); x.shadowColor = "rgba(0,0,0,.45)"; x.shadowBlur = W * .05; drawFit(x, p[1], 0, 0, W, H); x.restore();
}
/* 没有封面图时的抽象海报：六种构图，颜色从名字算出来 */
function artBase(x: Ctx, g: Game, W: number, H: number) {
  const r = rng(g.k * 7 + 3), h = g.hu, m = Math.min(W, H);
  const c1 = `hsl(${h} 40% 13%)`, c2 = `hsl(${(h + 28) % 360} 46% 23%)`, A = `hsl(${h} 76% 60%)`, B = `hsl(${(h + 150) % 360} 58% 64%)`, L = `hsl(${h} 40% 92%)`;
  let gr = x.createLinearGradient(0, 0, W * .4, H); gr.addColorStop(0, c2); gr.addColorStop(1, c1); x.fillStyle = gr; x.fillRect(0, 0, W, H);
  x.save();
  if (g.pat === 0) {
    const cx = W * (.3 + r() * .4), cy = H * .4, R = m * .34, sg = x.createLinearGradient(0, cy - R, 0, cy + R); sg.addColorStop(0, B); sg.addColorStop(1, A);
    x.fillStyle = sg; x.beginPath(); x.arc(cx, cy, R, 0, 7); x.fill(); x.fillStyle = c1;
    for (let i = 0; i < 6; i++) x.fillRect(0, cy + R * (.05 + i * .17), W, R * (.02 + i * .026));
  } else if (g.pat === 1) {
    x.translate(W / 2, H * .42); x.rotate(-.5 - r() * .3);
    for (let i = -4; i <= 4; i++) { x.fillStyle = i % 2 ? A : B; x.globalAlpha = .14 + Math.abs(i) % 3 * .24; x.fillRect(-W * 1.5, i * m * .19, W * 3, m * .09) }
  } else if (g.pat === 2) {
    const cx = r() < .5 ? 0 : W, cy = H * r() * .4; x.lineWidth = m * .034;
    for (let i = 1; i < 11; i++) { x.strokeStyle = i % 3 === 0 ? A : `rgba(255,255,255,${.05 + i * .012})`; x.beginPath(); x.arc(cx, cy, i * m * .12, 0, 7); x.stroke() }
  } else if (g.pat === 3) {
    x.fillStyle = L; x.beginPath(); x.arc(W * (.2 + r() * .6), H * .2, m * .07, 0, 7); x.fill();
    for (let l = 0; l < 4; l++) {
      const base = H * (.46 + l * .1); x.fillStyle = l === 0 ? B : `hsl(${h} ${38 + l * 8}% ${44 - l * 9}%)`; x.beginPath(); x.moveTo(0, H); x.lineTo(0, base); let xx = 0;
      while (xx < W) { const st = W * (.12 + r() * .18); x.lineTo(xx + st / 2, base - H * (.05 + r() * .13)); xx += st; x.lineTo(xx, base - H * r() * .04) }
      x.lineTo(W, H); x.closePath(); x.fill();
    }
  } else if (g.pat === 4) {
    const u = m * .16;
    for (let i = 0; i < 8; i++) {
      x.fillStyle = [A, B, L, c2][i % 4]!; x.globalAlpha = .88;
      x.fillRect(Math.floor(r() * W / u) * u, Math.floor(r() * (H * .6) / u) * u, u * (1 + Math.floor(r() * 3)), u * (1 + Math.floor(r() * 2)));
    }
  } else {
    const fam = font(g); x.font = `${fam.w} ${Math.round(m * 1.05)}px ${fam.f}`; x.textBaseline = "alphabetic";
    x.globalAlpha = .25; x.fillStyle = B; x.fillText(g.n[0] ?? "", W * .13, H * .8); x.globalAlpha = .92; x.fillStyle = A; x.fillText(g.n[0] ?? "", W * .07, H * .75);
  }
  x.restore();
  gr = x.createLinearGradient(0, H * .42, 0, H); gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(1, "rgba(0,0,0,.66)"); x.fillStyle = gr; x.fillRect(0, H * .42, W, H * .58);
  for (let i = 0, n = W * H / 240; i < n; i++) { x.fillStyle = r() < .5 ? "rgba(255,255,255,.035)" : "rgba(0,0,0,.05)"; x.fillRect(r() * W, r() * H, 1.3, 1.3) }
}
function coverText(x: Ctx, g: Game, W: number, H: number, P: number) {
  if (hasArt(g, W, H)) return;
  const s = W / 320, fam = font(g); x.save(); x.textBaseline = "alphabetic"; x.textAlign = "left";
  x.fillStyle = "rgba(255,255,255,.78)"; x.font = `500 ${Math.round(12 * s)}px ${UI}`; x.fillText(metaLine(g), P, P + 11 * s);
  x.fillStyle = "rgba(255,255,255,.62)"; x.font = `400 ${Math.round(11 * s)}px ${UI}`; x.fillText(g.dev.length > 30 ? g.dev.slice(0, 29) + "…" : g.dev, P, H - P);
  const ft = fitTitle(x, g.n, fam, W - P * 2, 3, Math.round(40 * s), Math.round(15 * s)), lh = ft.s * 1.05, base = H - P - 20 * s;
  x.fillStyle = "#fff"; x.font = `${fam.w} ${ft.s}px ${fam.f}`; x.shadowColor = "rgba(0,0,0,.35)"; x.shadowBlur = 8 * s;
  ft.lines.forEach((l, j) => x.fillText(l, P, base - (ft.lines.length - 1 - j) * lh)); x.restore();
}

const covers = new Map<number, HTMLCanvasElement>(), thumbs = new Map<number, string>();
/* 封面图到了或数据更新了：丢掉缓存，下次重画 */
export function forgetArt(g: Game) { covers.delete(g.i); thumbs.delete(g.i) }
export function caseCover(g: Game) {
  let c = covers.get(g.i);
  if (!c) { const W = 320, H = 445; c = cvs(W, H); const x = ctx(c); art(x, g, W, H); coverText(x, g, W, H, 24); covers.set(g.i, c) }
  return c;
}
export function thumb(g: Game) {
  let t = thumbs.get(g.i);
  if (!t) { const c = cvs(160, 222); ctx(c).drawImage(caseCover(g), 0, 0, 160, 222); t = c.toDataURL("image/png"); thumbs.set(g.i, t) }
  return t;
}
export function cartLabel(g: Game) {
  const W = 360, H = 300, c = cvs(W, H), x = ctx(c);
  x.save(); rr(x, 0, 0, W, H, 18); x.clip(); art(x, g, W, H); coverText(x, g, W, H, 22); x.restore(); return c;
}
/* 光盘印刷面：比例照真盘来。中孔 0.134（几何体上挖的），透明塑料区到 0.25，镜面环到 0.31，外面才是印刷区 */
const HUB = .25, MIRROR = .31;
export function discFace(g: Game) {
  const S = 512, C = S / 2, c = cvs(S, S), x = ctx(c);
  x.save(); x.beginPath(); x.arc(C, C, C, 0, 7); x.clip();
  discPrint(x, g, S, C);
  /* 镜面环：亮银色，带几圈细纹 */
  let gr = x.createRadialGradient(C, C, C * HUB, C, C, C * MIRROR);
  gr.addColorStop(0, "#8d939b"); gr.addColorStop(.35, "#e9ecf0"); gr.addColorStop(.7, "#b5bbc3"); gr.addColorStop(1, "#d6dadf");
  x.fillStyle = gr; x.beginPath(); x.arc(C, C, C * MIRROR, 0, 7); x.fill();
  /* 透明塑料区：看起来是烟灰色的透明片，压着几圈同心纹 */
  gr = x.createRadialGradient(C, C, C * .13, C, C, C * HUB);
  gr.addColorStop(0, "#3a3e45"); gr.addColorStop(.8, "#4b5058"); gr.addColorStop(1, "#5d636c");
  x.fillStyle = gr; x.beginPath(); x.arc(C, C, C * HUB, 0, 7); x.fill();
  x.lineWidth = 1;
  for (const [r, a] of [[.16, .22], [.19, .12], [.215, .18], [HUB, .35], [MIRROR, .28]] as const) { x.strokeStyle = `rgba(255,255,255,${a})`; x.beginPath(); x.arc(C, C, C * r, 0, 7); x.stroke() }
  x.strokeStyle = "rgba(0,0,0,.35)"; x.lineWidth = 2; x.beginPath(); x.arc(C, C, C * MIRROR + 1, 0, 7); x.stroke();
  /* 外缘一圈很细的透明边 */
  x.strokeStyle = "rgba(225,230,236,.55)"; x.lineWidth = 4; x.beginPath(); x.arc(C, C, C - 2, 0, 7); x.stroke();
  x.restore(); return c;
}
function discPrint(x: Ctx, g: Game, S: number, C: number) {
  /* 底图：宣传大图（不带字）> 清晰封面/头图 > 生成图（不再做 24×24 糊底） */
  const hasHero = !!g.imHero;
  const fallbackImg = !hasHero ? (g.imC || g.imH) : null;
  if (hasHero) {
    const im = g.imHero!, s = Math.max(S / im.naturalWidth, S / im.naturalHeight) * 1.08, w = im.naturalWidth * s, h = im.naturalHeight * s;
    x.drawImage(im, (S - w) / 2, (S - h) / 2, w, h);
  } else if (fallbackImg) {
    drawImg(x, fallbackImg, 0, 0, S, S);
  } else artBase(x, g, S, S);
  /* 边上压一圈像印刷的晕边；有单独 logo/标题时下半圈再压暗一点保证清晰 */
  const drawLabel = hasHero || !fallbackImg;
  if (drawLabel) {
    const gr = x.createLinearGradient(0, C * 1.1, 0, S); gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(1, "rgba(0,0,0,.55)"); x.fillStyle = gr; x.fillRect(0, C * 1.1, S, S);
  }
  const vig = x.createRadialGradient(C, C, C * .7, C, C, C); vig.addColorStop(0, "rgba(0,0,0,0)"); vig.addColorStop(1, "rgba(0,0,0,.35)"); x.fillStyle = vig; x.fillRect(0, 0, S, S);
  /* logo 放在中孔下面那一段弧里（回退封面图本身已带游戏名，避免文字叠重） */
  if (drawLabel) {
    const bw = C * 1.12, bh = C * .36, by = C * (1 + MIRROR + .1);
    x.save(); x.shadowColor = "rgba(0,0,0,.6)"; x.shadowBlur = 10;
    if (g.imLogo && g.logoBox) {
      const [lx, ly, lw, lh] = g.logoBox, s = Math.min(bw / lw, bh / lh), w = lw * s, h = lh * s;
      x.drawImage(g.imLogo, lx, ly, lw, lh, C - w / 2, by + (bh - h) / 2, w, h);
    } else {
      const fam = font(g), ft = fitTitle(x, g.n, fam, bw, 2, 44, 14), lh = ft.s * 1.05, top = by + (bh - lh * ft.lines.length) / 2 + ft.s * .85;
      x.font = `${fam.w} ${ft.s}px ${fam.f}`; x.fillStyle = "#fff"; x.textAlign = "center"; x.textBaseline = "alphabetic";
      ft.lines.forEach((l, i) => x.fillText(l, C, top + i * lh));
    }
    x.restore();
  }
  /* 外圈底部的小字，像真盘上的版权行 */
  const fine = [g.y ? "© " + g.y : "", g.pub || g.dev].filter(Boolean).join(" ").toUpperCase();
  if (fine) arcText(x, fine.length > 48 ? fine.slice(0, 47) + "…" : fine, C, C * .915, `500 ${Math.round(S / 46)}px ${UI}`, "rgba(255,255,255,.62)");
}
/* 沿底部的弧写字，字头朝圆心，从左往右读 */
function arcText(x: Ctx, t: string, C: number, r: number, f: string, color: string) {
  x.save(); x.font = f; x.fillStyle = color; x.textAlign = "center"; x.textBaseline = "middle";
  const chars = [...t], ws = chars.map(ch => x.measureText(ch).width + 1.2), total = ws.reduce((a, b) => a + b, 0);
  let a = Math.PI / 2 + total / r / 2;
  chars.forEach((ch, i) => {
    const w = ws[i]!, mid = a - w / r / 2;
    x.save(); x.translate(C + r * Math.cos(mid), C + r * Math.sin(mid)); x.rotate(mid - Math.PI / 2); x.fillText(ch, 0, 0); x.restore();
    a -= w / r;
  });
  x.restore();
}
export function spineArt(g: Game) {
  const W = 48, H = 600, c = cvs(W, H), x = ctx(c), gr = x.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, `hsl(${g.hu} 40% 22%)`); gr.addColorStop(1, `hsl(${g.hu} 42% 11%)`);
  x.fillStyle = gr; x.fillRect(0, 0, W, H); x.save(); x.translate(W / 2 + 1, 28); x.rotate(Math.PI / 2);
  const fam = font(g), ft = fitTitle(x, g.n, fam, H - 96, 1, 24, 11);
  x.font = `${fam.w} ${ft.s}px ${fam.f}`; x.fillStyle = "#fff"; x.textBaseline = "middle"; x.fillText(ft.lines[0] || g.n, 0, 0); x.restore();
  x.fillStyle = "rgba(255,255,255,.6)"; x.font = `500 12px ${UI}`; x.textAlign = "center"; x.fillText(g.y ? String(g.y) : "", W / 2, H - 18); return c;
}
/* 在 K 倍画布上按整像素画二维码，四周留白，保证手机能扫 */
function drawQR(x: Ctx, text: string, X: number, Y: number, S: number, K: number) {
  const q = qrMatrix(text); if (!q) return false;
  const Z = 3, tot = q.n + Z * 2, m = Math.max(1, Math.floor(S * K / tot)), px = m * tot, ox = Math.round(X * K + (S * K - px)), oy = Math.round(Y * K + (S * K - px));
  x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = "#fff"; x.fillRect(ox, oy, px, px); x.fillStyle = "#000";
  for (let yy = 0; yy < q.n; yy++) for (let xx = 0; xx < q.n; xx++) if (q.dark(xx, yy)) x.fillRect(ox + (xx + Z) * m, oy + (yy + Z) * m, m, m);
  x.restore(); return true;
}
/* 拿在手里那一款的背面：名字、简介、评测、价格，右下角是指向商店页的二维码 */
export function backArt(g: Game, kind: "cart" | "case") {
  const cart = kind === "cart", W = cart ? 300 : 320, H = cart ? 204 : 445, P = cart ? 16 : 22, K = 2, c = cvs(W * K, H * K), x = ctx(c); x.scale(K, K);
  x.fillStyle = "#ecebe6"; x.fillRect(0, 0, W, H); x.fillStyle = `hsl(${g.hu} 60% 45%)`; x.fillRect(0, 0, W, 5); x.textBaseline = "alphabetic";
  const fam = font(g), ft = fitTitle(x, g.n, fam, W - P * 2, cart ? 1 : 2, cart ? 20 : 28, 12); let y = P;
  x.fillStyle = "#141518"; x.font = `${fam.w} ${ft.s}px ${fam.f}`; ft.lines.forEach(l => { y += ft.s; x.fillText(l, P, y); y += ft.s * .12 });
  x.fillStyle = "#6a6e76"; x.font = `400 ${cart ? 10 : 12}px ${UI}`; y += cart ? 14 : 20; x.fillText([g.dev, g.y].filter(Boolean).join(" · "), P, y);
  const fs = cart ? 11 : 14, lh = fs * 1.55; x.fillStyle = "#2b2d32"; x.font = `400 ${fs}px ${UI}`; y += lh + 2;
  wrapText(x, g.desc, W - P * 2).slice(0, cart ? 3 : 6).forEach(l => { x.fillText(l, P, y); y += lh });
  if (!cart) {
    y += 14; const t = tier(g); x.fillStyle = t[1] === "good" ? "#1d7a4a" : t[1] === "mid" ? "#8a6200" : "#a8261b"; x.font = `600 15px ${UI}`;
    x.fillText(g.r === null ? t[0] : `${t[0]} · ${g.r}%`, P, y); x.fillStyle = "#141518"; x.font = `600 22px ${UI}`; x.fillText(priceTxt(g), P, y + 34);
  }
  x.fillStyle = "#9a9da3"; x.font = `400 ${cart ? 9 : 10}px ${UI}`; x.fillText(tr().art.backFoot, P, H - P * .7);
  const qs = cart ? 76 : 104, qy = H - (cart ? P * .5 : P) - qs;
  if (drawQR(x, storeUrl(g), W - P - qs, qy, qs, K)) { x.fillStyle = "#6a6e76"; x.font = `400 ${cart ? 9 : 11}px ${UI}`; x.fillText(tr().art.scanQr, P, H - P * .7 - (cart ? 13 : 16)) }
  return c;
}
export function plainBack(kind: "cart" | "case") {
  const cart = kind === "cart", W = cart ? 300 : 320, H = cart ? 204 : 445, c = cvs(W, H), x = ctx(c);
  x.fillStyle = cart ? "#e6e5e0" : "#17191d"; x.fillRect(0, 0, W, H);
  x.fillStyle = cart ? "rgba(0,0,0,.1)" : "rgba(255,255,255,.07)";
  for (let i = 0; i < 5; i++) x.fillRect(18, 22 + i * (cart ? 22 : 40), W * (.4 + ((i * 37) % 50) / 100), cart ? 7 : 10);
  return c;
}
export function gripArt(light: boolean) {
  const W = 256, H = 64, c = cvs(W, H), x = ctx(c), dk = light ? "rgba(0,0,0,.2)" : "rgba(0,0,0,.5)", hl = light ? "rgba(255,255,255,.55)" : "rgba(255,255,255,.1)";
  for (let i = 0; i < 5; i++) { const y = 8 + i * 10; x.fillStyle = dk; x.fillRect(16, y, W - 62, 4); x.fillStyle = hl; x.fillRect(16, y + 4, W - 62, 1.5) }
  x.fillStyle = light ? "rgba(0,0,0,.28)" : "rgba(255,255,255,.22)"; x.beginPath(); x.moveTo(W - 30, 20); x.lineTo(W - 17, 32); x.lineTo(W - 30, 44); x.closePath(); x.fill(); return c;
}
export function rainbowArt() {
  const S = 512, C = S / 2, c = cvs(S, S), x = ctx(c); x.fillStyle = "#c4c8ce"; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 360; i += 1.5) { const a = i * Math.PI / 180; x.fillStyle = `hsla(${(i * 2) % 360},80%,66%,.5)`; x.beginPath(); x.moveTo(C, C); x.arc(C, C, C, a, a + .032); x.closePath(); x.fill() }
  const rg = x.createRadialGradient(C, C, 0, C, C, C); rg.addColorStop(0, "rgba(205,209,214,1)"); rg.addColorStop(.35, "rgba(205,209,214,1)"); rg.addColorStop(.37, "rgba(205,209,214,.12)"); rg.addColorStop(.97, "rgba(205,209,214,0)"); rg.addColorStop(.99, "rgba(228,231,235,.9)");
  x.fillStyle = rg; x.fillRect(0, 0, S, S); x.strokeStyle = "rgba(255,255,255,.06)"; x.lineWidth = 1;
  for (let r = C * .38; r < C * .97; r += 3) { x.beginPath(); x.arc(C, C, r, 0, 7); x.stroke() }
  return c;
}
/* 光盘背面（数据面）的拉丝方向：每个点都沿着同心圆走，真光盘那道放射状的彩虹高光就是这么来的。红绿是方向，蓝是强度 */
export function discAniso() {
  const S = 256, C = S / 2, c = cvs(S, S), x = ctx(c), id = x.createImageData(S, S), d = id.data;
  for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
    const du = (px + .5) / S - .5, dv = .5 - (py + .5) / S, r = Math.hypot(du, dv) * 2, k = (py * S + px) * 4, m = Math.hypot(du, dv) || 1;
    d[k] = (-dv / m + 1) * 127.5; d[k + 1] = (du / m + 1) * 127.5; d[k + 2] = r < .36 ? 0 : 255; d[k + 3] = 255;
  }
  x.putImageData(id, 0, 0); return c;
}
/* 数据面刻图：像有些游戏盘在彩虹面上烧出图案那样。用正面同一张版面，在数据区（0.38~0.96）里
   烧过的地方变暗、变哑，没烧的地方还是彩虹镜面。出两张图：map 是颜色，rough 是粗糙度（灰度） */
let rainbowCv: HTMLCanvasElement | null = null;
export function discDataSide(g: Game) {
  const S = 512, C = S / 2, map = cvs(S, S), rough = cvs(S, S), x = ctx(map), o = ctx(rough);
  rainbowCv ??= rainbowArt(); x.drawImage(rainbowCv, 0, 0);
  const lay = cvs(S, S), lx = ctx(lay); lx.save(); lx.beginPath(); lx.arc(C, C, C, 0, 7); lx.clip(); discPrint(lx, g, S, C); lx.restore();
  try {
    const L = levels(lx.getImageData(0, 0, S, S).data), md = x.getImageData(0, 0, S, S), M = md.data, od = o.createImageData(S, S), O = od.data;
    const ss = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t) };
    for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
      const i = py * S + px, k = i * 4, r = Math.hypot(px + .5 - C, py + .5 - C) / C;
      const zone = ss(.375, .395, r) * (1 - ss(.945, .96, r)), burn = (1 - L[i]!) * zone;
      /* 烧过的地方：反光变弱，颜色偏一点暖灰，彩虹也跟着淡 */
      const keep = 1 - burn * .82;
      M[k] = M[k]! * keep + burn * 30; M[k + 1] = M[k + 1]! * keep + burn * 25; M[k + 2] = M[k + 2]! * keep + burn * 27;
      O[k] = O[k + 1] = O[k + 2] = (.13 + burn * .4) * 255; O[k + 3] = 255;
    }
    x.putImageData(md, 0, 0); o.putImageData(od, 0, 0);
  } catch {
    /* 读不了像素时退一步：直接把版面压暗叠上去 */
    x.save(); x.globalCompositeOperation = "multiply"; x.globalAlpha = .55; x.drawImage(lay, 0, 0); x.restore();
    o.fillStyle = "rgb(46,46,46)"; o.fillRect(0, 0, S, S);
  }
  return { map, rough };
}
/* 彩色版面转成 0~1 的明暗：取 3% 和 97% 拉开对比，再稍微提亮中间调 */
function levels(d: Uint8ClampedArray) {
  const n = d.length / 4, L = new Float32Array(n), hist = new Uint32Array(256);
  for (let i = 0; i < n; i++) { const y = .2126 * d[i * 4]! + .7152 * d[i * 4 + 1]! + .0722 * d[i * 4 + 2]!; L[i] = y; hist[y | 0]!++ }
  const at = (q: number) => { let s = 0; for (let v = 0; v < 256; v++) { s += hist[v]!; if (s >= n * q) return v } return 255 };
  const lo = at(.03), hi = Math.max(lo + 24, at(.97));
  for (let i = 0; i < n; i++) L[i] = Math.pow(Math.min(1, Math.max(0, (L[i]! - lo) / (hi - lo))), .85);
  return L;
}
export function silverArt() {
  const S = 256, C = S / 2, c = cvs(S, S), x = ctx(c), g = x.createRadialGradient(C, C, 0, C, C, C);
  g.addColorStop(0, "#aab0b8"); g.addColorStop(.4, "#dfe2e6"); g.addColorStop(1, "#c7ccd2"); x.fillStyle = g; x.fillRect(0, 0, S, S); return c;
}
export function trayArt() {
  const W = 256, H = 356, c = cvs(W, H), x = ctx(c); x.fillStyle = "#111216"; x.fillRect(0, 0, W, H); const cx = W / 2, cy = H / 2 - H * .066;
  x.strokeStyle = "rgba(255,255,255,.07)"; x.lineWidth = 2; x.beginPath(); x.arc(cx, cy, 124, 0, 7); x.stroke();
  x.fillStyle = "#1c1e23"; x.beginPath(); x.arc(cx, cy, 30, 0, 7); x.fill(); x.fillStyle = "#26282e"; x.beginPath(); x.arc(cx, cy, 14, 0, 7); x.fill();
  x.fillStyle = "rgba(255,255,255,.05)"; x.fillRect(W - 26, 18, 10, 40); x.fillRect(W - 26, H - 58, 10, 40); return c;
}
export interface ManualMeta {
  owner: string | null;
  index: number;
  total: number;
}

function fitOne(x: Ctx, s: string, maxW: number): string {
  if (x.measureText(s).width <= maxW) return s;
  let out = s;
  while (out.length > 1 && x.measureText(out + "…").width > maxW) out = out.slice(0, -1);
  return out + "…";
}

/* 未打开的光盘盒共用一张纯纸面，省显存 */
export function plainManual() {
  const W = 64, H = 88, c = cvs(W, H), x = ctx(c);
  x.fillStyle = "#efeae0"; x.fillRect(0, 0, W, H);
  return c;
}

/* 光盘盒左侧内页：这款游戏的复古纸质个人收藏卡 / 游玩档案 */
export function manualArt(g: Game, meta: ManualMeta) {
  const W = 320, H = 445, P = 22, K = 2, c = cvs(W * K, H * K), x = ctx(c);
  x.scale(K, K);
  const t = tr();

  /* 温润复古纸底 + 顶部主题色条 + 细内框 */
  const bg = x.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#f3efe6"); bg.addColorStop(1, "#eae4d8");
  x.fillStyle = bg; x.fillRect(0, 0, W, H);
  const accent = `hsl(${g.hu} 52% 44%)`;
  x.fillStyle = accent; x.fillRect(0, 0, W, 5);
  x.strokeStyle = "rgba(38,40,45,.1)"; x.lineWidth = 1;
  rr(x, 11.5, 13.5, W - 23, H - 25, 4); x.stroke();
  x.textBaseline = "alphabetic";

  /* 眉标 + 收藏编号 */
  x.fillStyle = "#7a756b"; x.font = `600 9.5px ${UI}`;
  x.fillText(t.art.manualCard, P, 30);
  const digits = Math.max(2, String(meta.total).length);
  const numTxt = `#${String(meta.index).padStart(digits, "0")} / ${String(meta.total).padStart(digits, "0")}`;
  x.textAlign = "right"; x.fillStyle = "#524e47"; x.font = `500 10px ui-monospace,Menlo,monospace`;
  x.fillText(numTxt, W - P, 30); x.textAlign = "left";

  /* 顶部横版小图 */
  const aw = W - P * 2, ah = 108, ay = 39;
  x.save(); rr(x, P, ay, aw, ah, 6); x.clip();
  const img = g.imH || g.imC;
  if (img) drawImg(x, img, P, ay, aw, ah);
  else { x.translate(P, ay); artBase(x, g, aw, ah) }
  x.restore();
  x.strokeStyle = "rgba(0,0,0,.14)"; x.lineWidth = 1;
  rr(x, P + .5, ay + .5, aw - 1, ah - 1, 6); x.stroke();

  /* 游戏标题与类型/年份/开发商 */
  const fam = font(g), ft = fitTitle(x, g.n, fam, aw, 2, 19, 13);
  let y = ay + ah + 8;
  x.fillStyle = "#181a1f"; x.font = `${fam.w} ${ft.s}px ${fam.f}`;
  ft.lines.forEach(l => { y += ft.s + 2; x.fillText(l, P, y) });
  y += 16;
  const sub = [g.g, g.y ? String(g.y) : "", g.dev].filter(Boolean).join(" · ");
  if (sub) {
    x.fillStyle = "#6e6a62"; x.font = `400 10.5px ${UI}`;
    x.fillText(fitOne(x, sub, aw), P, y);
  }

  /* 分割线 */
  const rule = (ry: number) => { x.fillStyle = "rgba(38,40,45,.12)"; x.fillRect(P, ry, aw, 1) };
  y += 12; rule(y);

  /* 2×2 个人游玩档案网格 */
  const colW = (aw - 14) / 2, c2 = P + colW + 14;
  const stat = (cx: number, sy: number, label: string, val: string) => {
    x.fillStyle = "#7d786e"; x.font = `500 9.5px ${UI}`; x.fillText(label, cx, sy);
    x.fillStyle = "#181a1f"; x.font = `600 13.5px ${UI}`; x.fillText(fitOne(x, val, colW), cx, sy + 18);
  };
  y += 20;
  stat(P, y, t.art.owner, meta.owner || t.art.ownerFallback);
  stat(c2, y, t.art.playtime, hoursTxt(g));
  y += 42;
  stat(P, y, t.art.lastTwoWeeks, g.two ? t.game.hours(g.two) : "0");
  stat(c2, y, t.art.lastPlayed, g.last === null && g.h ? t.detail.unknown : ago(g.last));

  y += 32; rule(y);

  /* 成就进度条 */
  y += 20;
  const a = g.ach;
  let achFrac = "…", achPct = 0, achNote = t.art.achLoading;
  if (a) {
    if (a.err || !a.has_stats) { achFrac = "—"; achNote = t.art.achNone }
    else {
      achPct = a.total ? Math.round(a.unlocked / a.total * 100) : 0;
      achFrac = `${a.unlocked} / ${a.total}`;
      achNote = a.unlocked ? t.art.achDone(achPct) : t.art.achZero;
    }
  }
  x.fillStyle = "#7d786e"; x.font = `500 9.5px ${UI}`; x.fillText(t.art.achievements, P, y);
  x.textAlign = "right"; x.fillStyle = "#26282d"; x.font = `600 11px ui-monospace,Menlo,monospace`;
  x.fillText(achFrac, W - P, y); x.textAlign = "left";

  const by = y + 9, bh = 6;
  x.fillStyle = "rgba(38,40,45,.12)"; rr(x, P, by, aw, bh, 3); x.fill();
  if (achPct > 0) {
    x.fillStyle = achPct === 100 ? "#1f7a4c" : accent;
    rr(x, P, by, Math.max(bh, aw * achPct / 100), bh, 3); x.fill();
  }
  x.fillStyle = "#6e6a62"; x.font = `400 10px ${UI}`; x.fillText(achNote, P, by + 20);

  /* 底部印记：评分 + Metacritic + AppID */
  const fy = H - 38; rule(fy);
  let fx = P;
  if (g.r !== null) {
    const tone = tier(g)[1];
    x.fillStyle = tone === "good" ? "#1d7a4a" : tone === "mid" ? "#8a6200" : "#a8261b";
    x.font = `600 11px ${UI}`;
    const rt = `Steam ${g.r}%`;
    x.fillText(rt, fx, H - 18);
    fx += x.measureText(rt).width + 10;
  }
  if (g.m) {
    const badge = `MC ${g.m}`;
    x.font = `600 9.5px ${UI}`;
    const bw = x.measureText(badge).width + 10;
    x.fillStyle = g.m >= 75 ? "#1f7a4c" : g.m >= 50 ? "#9c7212" : "#a8261b";
    rr(x, fx, H - 29, bw, 15, 3); x.fill();
    x.fillStyle = "#f4f1ea"; x.fillText(badge, fx + 5, H - 18.5);
  }
  x.textAlign = "right"; x.fillStyle = "#8a857b"; x.font = `400 9.5px ui-monospace,Menlo,monospace`;
  x.fillText(`APPID ${g.id}`, W - P, H - 18); x.textAlign = "left";
  return c;
}
export function shadowArt() {
  const S = 128, C = S / 2, c = cvs(S, S), x = ctx(c), g = x.createRadialGradient(C, C, 0, C, C, C);
  g.addColorStop(0, "rgba(0,0,0,.9)"); g.addColorStop(.45, "rgba(0,0,0,.45)"); g.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g; x.fillRect(0, 0, S, S); return c;
}
export function floorArt() {
  const S = 512, C = S / 2, c = cvs(S, S), x = ctx(c), g = x.createRadialGradient(C, C, 0, C, C, C);
  g.addColorStop(0, "rgba(20,22,28,.72)"); g.addColorStop(.2, "rgba(18,20,26,.82)"); g.addColorStop(.5, "rgba(17,19,25,.55)"); g.addColorStop(1, "rgba(17,19,25,0)");
  x.fillStyle = g; x.fillRect(0, 0, S, S); return c;
}
