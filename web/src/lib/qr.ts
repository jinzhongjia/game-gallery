/* 二维码编码（字节模式，纠错 M，版本 1–6），只用来在包装背面画商店链接 */
export interface QR { n: number; dark: (x: number, y: number) => boolean }

/* 每个版本在纠错 M 下：总码字数、每块纠错码字数、块数 */
const QR_M: [number, number, number][] = [[0, 0, 0], [26, 10, 1], [44, 16, 1], [70, 26, 1], [100, 18, 2], [134, 24, 2], [172, 16, 4]];
const GF_EXP = new Uint8Array(512), GF_LOG = new Uint8Array(256);
{
  let v = 1;
  for (let i = 0; i < 255; i++) { GF_EXP[i] = v; GF_LOG[v] = i; v <<= 1; if (v & 256) v ^= 0x11d }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255]!;
}
const gmul = (a: number, b: number) => a && b ? GF_EXP[GF_LOG[a]! + GF_LOG[b]!]! : 0;

function rsEc(data: number[], n: number): number[] {
  let g = [1];
  for (let i = 0; i < n; i++) {
    const ng = new Array<number>(g.length + 1).fill(0);
    g.forEach((c, j) => { ng[j]! ^= c; ng[j + 1]! ^= gmul(c, GF_EXP[i]!) });
    g = ng;
  }
  const r = new Array<number>(n).fill(0);
  for (const d of data) {
    const f = d ^ r[0]!; r.shift(); r.push(0);
    if (f) for (let j = 0; j < n; j++) r[j]! ^= gmul(g[j + 1]!, f);
  }
  return r;
}

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0, (_x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => x * y % 2 + x * y % 3 === 0,
  (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0,
];

export function qrMatrix(text: string, forceMask?: number): QR | null {
  const bytes = Array.from(unescape(encodeURIComponent(text)), ch => ch.charCodeAt(0));
  let v = 1;
  while (v <= 6 && QR_M[v]![0] - QR_M[v]![1] * QR_M[v]![2] < bytes.length + 2) v++;
  if (v > 6) return null;
  const [total, ec, nb] = QR_M[v]!, dataLen = total - ec * nb, bits: number[] = [];
  const put = (val: number, len: number) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1) };
  put(4, 4); put(bytes.length, 8); bytes.forEach(b => put(b, 8));
  put(0, Math.min(4, dataLen * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const cw: number[] = [];
  for (let i = 0; i < bits.length; i += 8) cw.push(bits.slice(i, i + 8).reduce((a, b) => a * 2 + b, 0));
  for (let p = 0xEC; cw.length < dataLen; p ^= 0xEC ^ 0x11) cw.push(p);
  const bl = dataLen / nb, blocks: number[][] = [], ecs: number[][] = [];
  for (let b = 0; b < nb; b++) { const d = cw.slice(b * bl, b * bl + bl); blocks.push(d); ecs.push(rsEc(d, ec)) }
  const seq: number[] = [];
  for (let i = 0; i < bl; i++) blocks.forEach(d => seq.push(d[i]!));
  for (let i = 0; i < ec; i++) ecs.forEach(e => seq.push(e[i]!));

  const n = v * 4 + 17;
  const mod: boolean[][] = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));
  const fn: boolean[][] = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));
  const set = (x: number, y: number, d: boolean) => { mod[y]![x] = d; fn[y]![x] = true };
  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0) }
  const finder = (cx: number, cy: number) => {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy));
      if (x >= 0 && x < n && y >= 0 && y < n) set(x, y, d !== 2 && d !== 4);
    }
  };
  finder(3, 3); finder(n - 4, 3); finder(3, n - 4);
  if (v > 1) {
    const a = n - 7;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(a + dx, a + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  /* 格式信息：纠错等级 M 的编号是 0，后面接掩码编号 */
  const fmt = (m: number) => {
    let r = m;
    for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    const b = ((m << 10) | r) ^ 0x5412, bit = (i: number) => ((b >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(i));
    set(8, n - 8, true);
  };
  fmt(0);
  let i = 0;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < n; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j, up = ((right + 1) & 2) === 0, y = up ? n - 1 - vert : vert;
      if (!fn[y]![x] && i < seq.length * 8) { mod[y]![x] = ((seq[i >>> 3]! >>> (7 - (i & 7))) & 1) === 1; i++ }
    }
  }
  const apply = (m: number) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fn[y]![x] && MASKS[m]!(x, y)) mod[y]![x] = !mod[y]![x] };
  const penalty = () => {
    let p = 0;
    const line = (get: (a: number, b: number) => boolean) => {
      for (let a = 0; a < n; a++) {
        let run = 1;
        for (let b = 1; b <= n; b++) {
          if (b < n && get(a, b) === get(a, b - 1)) run++;
          else { if (run >= 5) p += run - 2; run = 1 }
        }
        for (let b = 0; b + 10 < n + 1; b++) {
          let s = "";
          for (let k = 0; k < 11 && b + k < n; k++) s += get(a, b + k) ? 1 : 0;
          if (s === "10111010000" || s === "00001011101") p += 40;
        }
      }
    };
    line((a, b) => mod[a]![b]!); line((a, b) => mod[b]![a]!);
    let dark = 0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (mod[y]![x]) dark++;
      if (x < n - 1 && y < n - 1) { const c = mod[y]![x]; if (c === mod[y]![x + 1] && c === mod[y + 1]![x] && c === mod[y + 1]![x + 1]) p += 3 }
    }
    return p + Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
  };
  let best = forceMask ?? 0;
  if (forceMask === undefined) {
    let bp = Infinity;
    for (let m = 0; m < 8; m++) { apply(m); fmt(m); const s = penalty(); if (s < bp) { bp = s; best = m } apply(m) }
  }
  apply(best); fmt(best);
  return { n, dark: (x, y) => mod[y]![x]! };
}
