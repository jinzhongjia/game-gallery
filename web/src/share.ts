/* 分享图：1080×1350，中间放当前 3D 画面（没有 3D 就排封面） */
import { type Game, type Me, tier, priceTxt, hoursTxt, money } from "./lib/game";
import { cvs, rr, UI, caseCover } from "./gallery/art";

export function drawShare(o: { me: Me | null; games: Game[]; cur: Game | null; glCanvas: HTMLCanvasElement | null; hours: boolean; value: boolean }) {
  const G = o.games, W = 1080, H = 1350, cv = cvs(W, H), x = cv.getContext("2d")!;
  const bg = x.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#1b1f27"); bg.addColorStop(1, "#111318"); x.fillStyle = bg; x.fillRect(0, 0, W, H);
  const P = 72, f = (w: number, s: number) => `${w} ${s}px ${UI}`; x.textBaseline = "alphabetic";
  x.fillStyle = "#f2f2f3"; x.font = f(600, 58); x.fillText((o.me?.persona || "我") + " 的收藏", P, P + 56);
  const played = G.filter(g => (g.h ?? 0) > 0).length, tot = Math.round(G.reduce((s, g) => s + (g.h || 0), 0)), val = G.reduce((s, g) => s + (g.p || 0), 0), cur = (G.find(g => g.pc) || { pc: null }).pc;
  const parts = [G.length + " 款游戏", "玩过 " + played + " 款"]; if (o.hours && tot) parts.push("共 " + tot.toLocaleString("zh-CN") + " 小时");
  x.font = f(400, 30); x.fillStyle = "#8e929b"; x.fillText(parts.join("  ·  "), P, P + 110);
  const bx = P, by = P + 150, bw = W - P * 2, bh = 690; x.save(); rr(x, bx, by, bw, bh, 28); x.clip(); x.fillStyle = "#14171d"; x.fillRect(bx, by, bw, bh);
  let used = false; const glc = o.glCanvas;
  if (glc && glc.width > 0) {
    try { const sw = glc.width, sh = glc.height, sc = Math.max(bw / sw, bh / sh), dw = sw * sc, dh = sh * sc; x.drawImage(glc, bx + (bw - dw) / 2, by + (bh - dh) / 2, dw, dh); used = true } catch { used = false }
  }
  if (!used) { const cw = (bw - 5 * 24) / 4, ch = cw * 445 / 320; G.slice(0, 8).forEach((g, k) => { x.drawImage(caseCover(g), bx + 24 + (k % 4) * (cw + 24), by + 48 + Math.floor(k / 4) * (ch + 36), cw, ch) }) }
  x.restore(); x.strokeStyle = "rgba(255,255,255,.08)"; x.lineWidth = 2; rr(x, bx, by, bw, bh, 28); x.stroke();
  const g = o.cur || G[0]!; let y = by + bh + 76;
  x.fillStyle = "#f2f2f3"; x.font = f(600, 44); x.fillText(g.n.length > 28 ? g.n.slice(0, 27) + "…" : g.n, P, y);
  x.font = f(400, 28); x.fillStyle = "#8e929b"; x.fillText([g.r === null ? "" : `${tier(g)[0]} ${g.r}%`, priceTxt(g), o.hours && g.h ? "玩了 " + hoursTxt(g) : ""].filter(Boolean).join("  ·  "), P, y + 48);
  y += 104; const top = G[0]!;
  const boxes: [string, string, string][] = [["最常玩", top.n, o.hours && top.h ? hoursTxt(top) : ""], ["好评如潮", G.filter(a => a.rs === 9).length + " 款", ""]];
  if (o.value && val) boxes.unshift(["库存总价值", money(Math.round(val), cur), "按今天的标价"]);
  const w3 = (bw - (boxes.length - 1) * 20) / boxes.length;
  boxes.forEach((b, k) => {
    const X = P + k * (w3 + 20); x.fillStyle = "rgba(255,255,255,.05)"; rr(x, X, y, w3, 150, 20); x.fill();
    x.fillStyle = "#8e929b"; x.font = f(400, 24); x.fillText(b[0], X + 26, y + 44); x.fillStyle = "#f2f2f3"; x.font = f(600, 36);
    let s = b[1]; while (x.measureText(s).width > w3 - 52 && s.length > 2) s = s.slice(0, -2) + "…"; x.fillText(s, X + 26, y + 94);
    if (b[2]) { x.fillStyle = "#5f636c"; x.font = f(400, 20); x.fillText(b[2], X + 26, y + 128) }
  });
  x.font = f(400, 22); x.fillStyle = "#5f636c"; x.fillText("数据来自 Steam · 本站与 Valve 和 Steam 无关", P, H - 50);
  return cv.toDataURL("image/png");
}
