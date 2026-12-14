/* 3D 陈列：three.js 场景、摆放、动画和拖拽，界面通过回调拿到状态变化 */
import * as T from "three";
import { type Game, type Skin, type Lay, clamp, sm, ease, mod } from "../lib/game";
import * as A from "./art";
import { loadImg, loadDiscArt } from "./images";

/* 沿用原来的配色和亮度：颜色按旧版方式处理，灯光强度乘 π（新版 three.js 灯光单位变了） */
T.ColorManagement.enabled = false;
const PI = Math.PI;

export interface GalleryEvents {
  onCur(cur: number): void;
  onInspect(on: boolean): void;
  onOpen(open: boolean): void;
  onImage(g: Game): void;
  onLost(): void;
  owner?(): string | null;
}

/* 尺寸：宽、高、厚，多米诺间距。原点在底面中心，正面朝 +z */
const SK: Record<Skin, { w: number; h: number; t: number; dg: number }> = {
  cart: { w: .86, h: .96, t: .11, dg: .23 }, disc: { w: 1.12, h: 1.17, t: .016, dg: .12 }, case: { w: .92, h: 1.28, t: .1, dg: .22 },
};
type Dim = (typeof SK)[Skin];
const TAN = Math.tan(15 * PI / 180);
const AX = { x: new T.Vector3(1, 0, 0), y: new T.Vector3(0, 1, 0), z: new T.Vector3(0, 0, 1) };

interface Shadow { x: number; z: number; y: number; sx: number; sz: number; o: number }
interface Pose { p: T.Vector3; q: T.Quaternion; s: number; vis: boolean; mir: boolean; sh: Shadow }
interface Item {
  g: Game; grp: T.Group; body: Partial<Record<Skin, T.Group>>; p: T.Vector3; q: T.Quaternion; s: number; vis: boolean;
  mir: T.Group | null; mirSkin: Skin | null; pairs: [T.Object3D, T.Object3D][]; shp: Shadow; sh: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial>;
  back: { cart?: T.Mesh; case?: T.Mesh; manual?: T.Mesh; disc?: T.Mesh; cartDone?: boolean; caseDone?: boolean; discDone?: boolean }; stand: T.Mesh | null; lid: T.Group | null; caseDisc: T.MeshPhysicalMaterial | null;
}

function rrShape(w: number, h: number, r: number, ch?: number) {
  const s = new T.Shape(), x = -w / 2, y = -h / 2; s.moveTo(x + r, y);
  if (ch) { s.lineTo(x + w - ch, y); s.lineTo(x + w, y + ch) } else { s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r) }
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
function extrude(shape: T.Shape, depth: number, bv: number) {
  const core = depth - 2 * bv, g = new T.ExtrudeGeometry(shape, { depth: core, bevelEnabled: true, bevelThickness: bv, bevelSize: bv, bevelSegments: 4, curveSegments: 10 });
  g.translate(0, 0, -core / 2); return g;
}
const lin = (c: T.ColorRepresentation) => new T.Color(c).convertSRGBToLinear();
const mStd = (o: T.MeshStandardMaterialParameters) => new T.MeshStandardMaterial(o);
const mPhy = (o: T.MeshPhysicalMaterialParameters) => new T.MeshPhysicalMaterial(o);

export class Gallery {
  /* 当前列表（筛选后的游戏下标）和浏览状态 */
  F: number[] = []; fi = new Map<number, number>();
  skin: Skin = "cart"; lay: Lay = "row";
  pos = 0; goal = 0; cur = 0; insp = false; rx = 0; ry = 0; ryTo: number | null = null; sw = 0; amp = 0; lastRot = -9; open = 0; openGoal = 0;

  private renderer: T.WebGLRenderer; private scene = new T.Scene(); private camera = new T.PerspectiveCamera(30, 1, .1, 80);
  private ray = new T.Raycaster(); private ndc = new T.Vector2(); private floor: T.Mesh;
  private items: Item[] = []; private mats = new Map<string, T.Material>(); private geo: Record<string, T.BufferGeometry> = {};
  private shadowMat: T.MeshBasicMaterial;
  private camP = new T.Vector3(0, 1, 6); private camL = new T.Vector3(0, .5, 0); private cg = { p: new T.Vector3(), l: new T.Vector3() };
  private V1 = new T.Vector3(); private V2 = new T.Vector3(); private Q1 = new T.Quaternion(); private Q2 = new T.Quaternion(); private RM = new T.Matrix4().makeScale(1, -1, 1);
  private P: Pose = { p: new T.Vector3(), q: new T.Quaternion(), s: 1, vis: false, mir: false, sh: { x: 0, z: 0, y: 0, sx: 1, sz: 1, o: 0 } };
  private SW = 390; private SH = 480; private last = 0; private started = false; private openT = 0; private sweepT = 0; private raf = 0; private alive = true;
  private drag = { down: false, on: false, x: 0, y: 0, lx: 0, ly: 0, ax: null as "x" | "y" | null, hist: [] as [number, number][] };
  private wAcc = 0; private off: (() => void)[] = [];

  /* 没有 WebGL 时返回 null，界面改用封面墙 */
  static create(canvas: HTMLCanvasElement, games: Game[], ev: GalleryEvents): Gallery | null {
    let r: T.WebGLRenderer;
    try { r = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: "high-performance" }) } catch { return null }
    if (!r || !r.getContext || !r.getContext()) return null;
    return new Gallery(canvas, r, games, ev);
  }

  private constructor(private canvas: HTMLCanvasElement, renderer: T.WebGLRenderer, private games: Game[], private ev: GalleryEvents) {
    this.renderer = renderer;
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05; renderer.setClearColor(0x000000, 0);
    const sc = this.scene; sc.fog = new T.Fog(0x171a21, 8, 20);
    let env: T.Texture | null = null; try { env = this.makeEnv(); sc.environment = env } catch { env = null }
    sc.add(new T.HemisphereLight(0xc8d2e0, 0x1a1d24, (env ? .3 : .9) * PI));
    const key = new T.DirectionalLight(0xffffff, PI); key.position.set(2.5, 6, 4); sc.add(key);
    const rim = new T.DirectionalLight(0x9fb4ff, .45 * PI); rim.position.set(-4, 3, -5); sc.add(rim);
    this.floor = new T.Mesh(new T.PlaneGeometry(36, 36), new T.MeshBasicMaterial({ map: this.tex(A.floorArt()), transparent: true, toneMapped: false }));
    this.floor.rotation.x = -PI / 2; sc.add(this.floor);
    this.geo.shadow = new T.PlaneGeometry(1, 1);
    this.shadowMat = new T.MeshBasicMaterial({ map: this.tex(A.shadowArt()), transparent: true, depthWrite: false, toneMapped: false, opacity: .5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    games.forEach(g => {
      const grp = new T.Group(); grp.userData.gi = g.i; grp.visible = false; sc.add(grp);
      const sh = new T.Mesh(this.geo.shadow as T.PlaneGeometry, this.shadowMat.clone()); sh.rotation.order = "YXZ"; sh.rotation.x = -PI / 2; sh.renderOrder = 1; sh.visible = false; sc.add(sh);
      this.items.push({ g, grp, body: {}, p: new T.Vector3(), q: new T.Quaternion(), s: 1, vis: false, mir: null, mirSkin: null, pairs: [], shp: { x: 0, z: 0, y: 0, sx: 1, sz: 1, o: 0 }, sh, back: {}, stand: null, lid: null, caseDisc: null });
    });
    this.bind();
    this.raf = requestAnimationFrame(this.frame);
  }

  /* ---------- 对外 ---------- */
  setList(F: number[], cur: number) {
    this.F = F; this.fi = new Map(F.map((gi, j) => [gi, j]));
    this.exitInspect(); this.cur = clamp(cur, 0, Math.max(0, F.length - 1)); this.pos = this.goal = this.cur; this.ev.onCur(this.cur);
  }
  setSkin(v: Skin) { if (v === this.skin) return; this.exitInspect(); this.skin = v; for (const it of this.items) { for (const b of Object.values(it.body)) b.visible = false; if (it.mir) it.mir.visible = false; it.mirSkin = null; it.vis = false } }
  setLayout(v: Lay) {
    if (v === this.lay) return; this.exitInspect(); const c = this.cur; this.lay = v; this.pos = this.goal = c; this.cur = c;
  }
  goTo(j: number) {
    const n = this.F.length; if (!n) return;
    if (this.lay === "ring") { let d = j - mod(Math.round(this.goal), n); d -= n * Math.round(d / n); this.goal = Math.round(this.goal) + d } else this.goal = j;
  }
  step(s: number) {
    if (!this.F.length) return; if (this.insp) this.exitInspect();
    let g = Math.round(this.goal) + s; if (this.lay !== "ring") g = clamp(g, 0, this.F.length - 1); this.goal = g;
  }
  enterInspect() {
    if (!this.F.length || this.insp) return;
    const it = this.items[this.F[this.cur]!]; if (it && it.mirSkin !== this.skin) this.ensureBody(it);
    Object.assign(this, { insp: true, rx: 0, ry: 0, sw: 0, amp: 0, lastRot: -9, open: 0, openGoal: 0, goal: Math.round(this.pos) });
    if (it) this.ensureBack(it);
    this.ryTo = null; this.ev.onInspect(true); this.ev.onOpen(false);
    clearTimeout(this.openT); if (this.skin === "case") this.openT = window.setTimeout(() => { if (this.insp && this.skin === "case") this.setOpen(true) }, 650);
  }
  exitInspect() { if (!this.insp) return; this.insp = false; clearTimeout(this.openT); this.openGoal = 0; this.ev.onInspect(false) }
  setOpen(v: boolean) { this.openGoal = v ? 1 : 0; this.ev.onOpen(v) }
  /** 拿近看时转半圈，看背面（光盘就是彩虹数据面上的刻图） */
  flip() { if (!this.insp) return; this.ryTo = Math.round(this.ry / PI) * PI + PI; this.lastRot = performance.now() / 1000 }
  /* 封面图到了或数据更新了：丢掉这款已经画好的贴图，下一帧重画 */
  invalidate(g: Game) { A.forgetArt(g); this.release(g) }
  private manualMeta(g: Game): A.ManualMeta { return { owner: this.ev.owner?.() ?? null, index: g.i + 1, total: this.items.length } }
  /* 成就等个人数据补齐后，原地刷新当前已打开光盘盒的收藏卡 */
  refreshManual(g: Game) {
    const it = this.items[g.i];
    if (!it || !it.back.manual || !it.back.caseDone) return;
    const old = it.back.manual.material as T.MeshStandardMaterial;
    const map = this.tex(A.manualArt(g, this.manualMeta(g)));
    if (old !== this.mats.get("manual")) { old.map?.dispose(); old.map = map; old.needsUpdate = true }
    else it.back.manual.material = mStd({ map, roughness: .82 });
  }
  /* 宣传大图 / logo 补齐后，原地刷新光盘盒里那张光盘的印刷面 */
  private refreshCaseDisc(g: Game) {
    if (this.skin !== "case") { this.invalidate(g); return }
    const df = this.mats.get("df" + g.i) as T.MeshPhysicalMaterial | undefined;
    if (df) { df.map?.dispose(); df.dispose(); this.mats.delete("df" + g.i) }
    const it = this.items[g.i];
    if (it && it.caseDisc && it.back.caseDone) {
      it.caseDisc.map = this.discFrontMat(g).map; it.caseDisc.needsUpdate = true;
    }
  }
  refreshLocale() {
    for (const it of this.items) {
      if (it.back.cartDone || it.back.caseDone) { A.forgetArt(it.g); this.release(it.g) }
    }
    if (this.insp && this.F.length) { const it = this.items[this.F[this.cur]!]; if (it) { this.ensureBody(it); this.ensureBack(it) } }
  }
  canvasEl() { return this.canvas }
  dispose() { this.alive = false; cancelAnimationFrame(this.raf); this.off.forEach(f => f()); this.renderer.dispose() }
  resize(w: number, h: number) {
    this.SW = w || 390; this.SH = h || 480; this.renderer.setSize(this.SW, this.SH, false);
    this.camera.aspect = this.SW / this.SH; this.camera.updateProjectionMatrix();
  }
  /* 调试和测试用 */
  debug() { return { items: this.items, camera: this.camera, tap: (j: number) => this.tap(j), layout: (dt: number) => this.layout(dt), physics: (dt: number) => this.physics(dt) } }

  /* ---------- 贴图和材质 ---------- */
  private tex(cv: HTMLCanvasElement) {
    const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy ? this.renderer.capabilities.getMaxAnisotropy() : 1); return t;
  }
  /* 粗糙度、方向这类数据图不能按颜色解码 */
  private dataTex(cv: HTMLCanvasElement) { const t = new T.CanvasTexture(cv); t.colorSpace = T.NoColorSpace; t.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy ? this.renderer.capabilities.getMaxAnisotropy() : 1); return t }
  private M<X extends T.Material>(key: string, fn: () => X): X { let m = this.mats.get(key); if (!m) { m = fn(); this.mats.set(key, m) } return m as X }
  private makeEnv() {
    const pm = new T.PMREMGenerator(this.renderer), sc = new T.Scene();
    const room = new T.Mesh(new T.BoxGeometry(24, 12, 24), new T.MeshBasicMaterial({ color: 0x202226, side: T.BackSide })); room.position.y = 5; sc.add(room);
    const pan = (w: number, h: number, x: number, y: number, z: number, rx: number, ry: number, v: number) => {
      const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(v, v, v) })); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); sc.add(m);
    };
    pan(10, 5, 0, 10.9, 0, PI / 2, 0, 5); pan(4, 7, -11.9, 5, 1, 0, PI / 2, 2.6); pan(4, 7, 11.9, 5, -1, 0, -PI / 2, 1.8); pan(14, 2.4, 0, 4, -11.9, 0, 0, 1.3); pan(14, 2.4, 0, 3, 11.9, 0, PI, .7);
    const rt = pm.fromScene(sc, .035); pm.dispose(); return rt.texture;
  }

  /* ---------- 三种外形 ---------- */
  /* 卡带：圆角外壳，右下切角，正面贴标签，下方防滑纹，背面贴说明 */
  private buildCart(it: Item) {
    const g = it.g, D = SK.cart, o = new T.Group(), geo = this.geo;
    if (!geo.cart) { const bs = .012; geo.cart = extrude(rrShape(D.w - 2 * bs, D.h - 2 * bs, .05, .09), D.t, bs); geo.label = new T.PlaneGeometry(.72, .6); geo.grip = new T.PlaneGeometry(.46, .12); geo.cartBack = new T.PlaneGeometry(.62, .42) }
    const light = g.shell === "#e3dfd5";
    const body = new T.Mesh(geo.cart, this.M("s" + g.shell, () => mPhy({ color: lin(g.shell), roughness: .44, metalness: 0, clearcoat: .35, clearcoatRoughness: .32 }))); body.position.y = D.h / 2; o.add(body);
    const lab = new T.Mesh(geo.label, mStd({ map: this.tex(A.cartLabel(g)), roughness: .5, alphaTest: .5 })); lab.position.set(0, D.h / 2 + .11, D.t / 2 + .0015); o.add(lab);
    const grip = new T.Mesh(geo.grip, this.M("grip" + light, () => mStd({ map: this.tex(A.gripArt(light)), transparent: true, depthWrite: false, roughness: .6 }))); grip.position.set(0, D.h / 2 - .34, D.t / 2 + .0015); o.add(grip);
    const bk = new T.Mesh(geo.cartBack, this.M("cartBack", () => mStd({ map: this.tex(A.plainBack("cart")), roughness: .7 }))); bk.rotation.y = PI; bk.position.set(0, D.h / 2 + .08, -D.t / 2 - .0015); o.add(bk);
    it.back.cart = bk; return o;
  }
  private discFrontMat(g: Game) { return this.M("df" + g.i, () => mPhy({ map: this.tex(A.discFace(g)), roughness: .32, metalness: .12, clearcoat: .7, clearcoatRoughness: .12 })) }
  /* 光盘背面（数据面）：彩虹镜面，沿同心圆拉丝出放射高光，随角度泛一点彩 */
  private dataSideMat(map: T.Texture, rough: T.Texture | null) {
    return mPhy({
      map, roughnessMap: rough, roughness: rough ? 1 : .14, metalness: 1, envMapIntensity: 1.6,
      anisotropy: .55, anisotropyMap: this.M("discAniso", () => new T.MeshBasicMaterial({ map: this.dataTex(A.discAniso()) })).map,
      iridescence: .35, iridescenceIOR: 1.3, iridescenceThicknessRange: [220, 480],
    });
  }
  private discMesh(front: T.Material) {
    const D = SK.disc, R = .56, t = D.t, o = new T.Group(), geo = this.geo;
    if (!geo.discF) { geo.discF = new T.RingGeometry(.075, R, 96, 1); geo.discE = new T.CylinderGeometry(R, R, t, 96, 1, true).rotateX(PI / 2); geo.discH = new T.CylinderGeometry(.075, .075, t, 32, 1, true).rotateX(PI / 2); geo.stand = new T.BoxGeometry(.34, .07, .15) }
    const f = new T.Mesh(geo.discF, front); f.position.z = t / 2; o.add(f);
    const b = new T.Mesh(geo.discF, this.M("rainbow", () => this.dataSideMat(this.tex(A.rainbowArt()), null))); b.rotation.y = PI; b.position.z = -t / 2; o.add(b); o.userData.back = b;
    o.add(new T.Mesh(geo.discE, this.M("discEdge", () => mStd({ color: lin("#c9cdd3"), metalness: .8, roughness: .35 }))));
    o.add(new T.Mesh(geo.discH, this.M("discHole", () => mStd({ color: lin("#aab0b8"), metalness: .6, roughness: .4, side: T.DoubleSide }))));
    return o;
  }
  /* 裸光盘：竖着插在透明小底座上 */
  private buildDisc(it: Item) {
    const o = new T.Group(), disk = this.discMesh(this.discFrontMat(it.g)); disk.position.y = .05 + .56; o.add(disk); it.back.disc = disk.userData.back as T.Mesh;
    const st = new T.Mesh(this.geo.stand, this.M("stand", () => mPhy({ color: 0xffffff, transparent: true, opacity: .2, roughness: .06, clearcoat: 1, envMapIntensity: 1.4, depthWrite: false })));
    st.position.y = .035; st.renderOrder = 2; o.add(st); it.stand = st; return o;
  }
  /* 光盘盒：底壳加可以打开的前盖，铰链在左边，里面放着同款光盘 */
  private buildCase(it: Item) {
    const g = it.g, D = SK.case, o = new T.Group(), th = D.t / 2, W = D.w, H = D.h, geo = this.geo;
    if (!geo.half) { const bs = .006; geo.half = extrude(rrShape(W - 2 * bs, H - 2 * bs, .035), th, bs); geo.cover = new T.PlaneGeometry(W - .03, H - .03); geo.spine = new T.PlaneGeometry(D.t, H - .02); geo.inner = new T.PlaneGeometry(W - .07, H - .07) }
    const plastic = this.M("casePl", () => mPhy({ color: lin("#15171b"), roughness: .34, metalness: 0, clearcoat: .9, clearcoatRoughness: .22 }));
    const tray = new T.Mesh(geo.half, plastic); tray.position.set(0, H / 2, -th / 2); o.add(tray);
    const inner = new T.Mesh(geo.inner, this.M("tray", () => mStd({ map: this.tex(A.trayArt()), roughness: .55 }))); inner.position.set(0, H / 2, .0012); o.add(inner);
    const silver = this.M("silver", () => new T.MeshBasicMaterial({ map: this.tex(A.silverArt()) })) as T.MeshBasicMaterial;
    it.caseDisc = mPhy({ map: silver.map, roughness: .3, metalness: .3, clearcoat: .6, clearcoatRoughness: .15 });
    const disk = this.discMesh(it.caseDisc); disk.scale.setScalar(.76); disk.position.set(0, H / 2 + .08, .0082); o.add(disk);
    const spine = new T.Mesh(geo.spine, mStd({ map: this.tex(A.spineArt(g)), roughness: .45 })); spine.rotation.y = -PI / 2; spine.position.set(-W / 2 - .0012, H / 2, 0); o.add(spine);
    const bk = new T.Mesh(geo.cover, this.M("caseBack", () => mPhy({ map: this.tex(A.plainBack("case")), roughness: .35, clearcoat: .8, clearcoatRoughness: .2 }))); bk.rotation.y = PI; bk.position.set(0, H / 2, -D.t / 2 - .0012); o.add(bk); it.back.case = bk;
    const hinge = new T.Group(); hinge.position.set(-W / 2, H / 2, 0); o.add(hinge);
    const lid = new T.Mesh(geo.half, plastic); lid.position.set(W / 2, 0, th / 2); hinge.add(lid);
    const cover = new T.Mesh(geo.cover, mPhy({ map: this.tex(A.caseCover(g)), roughness: .32, clearcoat: 1, clearcoatRoughness: .07 })); cover.position.set(W / 2, 0, th + .0012); hinge.add(cover);
    const man = new T.Mesh(geo.cover, this.M("manual", () => mStd({ map: this.tex(A.plainManual()), roughness: .82 }))); man.rotation.y = PI; man.position.set(W / 2, 0, -.0012); hinge.add(man); it.back.manual = man;
    it.lid = hinge; return o;
  }
  /* 只给拿在手里的那一款画专属背面和收藏卡，省显存 */
  private ensureBack(it: Item) {
    const g = it.g;
    if (this.skin === "cart" && it.back.cart && !it.back.cartDone) { it.back.cart.material = mStd({ map: this.tex(A.backArt(g, "cart")), roughness: .6 }); it.back.cartDone = true }
    if (this.skin === "case" && it.back.case && it.caseDisc && !it.back.caseDone) {
      it.back.case.material = mPhy({ map: this.tex(A.backArt(g, "case")), roughness: .35, clearcoat: .8, clearcoatRoughness: .2 });
      if (it.back.manual) it.back.manual.material = mStd({ map: this.tex(A.manualArt(g, this.manualMeta(g))), roughness: .82 });
      it.caseDisc.map = this.discFrontMat(g).map; it.caseDisc.needsUpdate = true; it.back.caseDone = true;
      loadDiscArt(g, x => this.refreshCaseDisc(x));
    }
    if (this.skin === "disc" && it.back.disc && !it.back.discDone) {
      const d = A.discDataSide(g); it.back.disc.material = this.dataSideMat(this.tex(d.map), this.dataTex(d.rough)); it.back.discDone = true;
    }
  }
  private body(it: Item, skin: Skin) {
    let b = it.body[skin];
    if (!b) { b = skin === "cart" ? this.buildCart(it) : skin === "disc" ? this.buildDisc(it) : this.buildCase(it); b.visible = false; it.grp.add(b); it.body[skin] = b }
    return b;
  }
  /* 地面倒影：把当前外观复制一份，每帧沿地面翻转 */
  private makeMirror(it: Item, b: T.Group) {
    if (it.mir) this.scene.remove(it.mir);
    const m = b.clone(), root = new T.Group(); root.matrixAutoUpdate = false; root.add(m);
    const src: T.Object3D[] = [], dst: T.Object3D[] = []; b.traverse(o => { src.push(o) }); m.traverse(o => { dst.push(o) });
    it.pairs = src.map((o, i) => [o, dst[i]!]);
    m.traverse(o => { const mt = (o as T.Mesh).material as T.Material | undefined; if (mt && mt.transparent) o.renderOrder = -1 });
    root.visible = false; this.scene.add(root); it.mir = root;
  }
  /* 游戏库可能有上千款：外形只在第一次要显示时才造，封面图也到那时才去拉 */
  private ensureBody(it: Item) {
    const b = this.body(it, this.skin);
    for (const [k, v] of Object.entries(it.body)) v.visible = k === this.skin;
    this.makeMirror(it, b); it.mirSkin = this.skin;
    if (this.insp && this.items[this.F[this.cur]!] === it) this.ensureBack(it);
    loadImg(it.g, g => { this.invalidate(g); this.ev.onImage(g) });
    if (this.skin === "disc") loadDiscArt(it.g, g => { this.invalidate(g); this.ev.onImage(g) });
  }
  private disposeTree(o: T.Object3D) {
    const keep = new Set<unknown>(this.mats.values()); for (const m of this.mats.values()) keep.add((m as T.MeshStandardMaterial).map);
    o.traverse(n => {
      const ms = (n as T.Mesh).material ? ([] as T.Material[]).concat((n as T.Mesh).material as T.Material) : [];
      for (const mt of ms) {
        if (keep.has(mt)) continue; const sm = mt as T.MeshStandardMaterial;
        for (const t of [sm.map, sm.roughnessMap]) if (t && !keep.has(t)) t.dispose(); mt.dispose();
      }
    });
  }
  private release(g: Game) {
    const df = this.mats.get("df" + g.i) as T.MeshPhysicalMaterial | undefined; this.mats.delete("df" + g.i);
    const it = this.items[g.i]; if (!it) return;
    for (const b of Object.values(it.body)) { it.grp.remove(b); this.disposeTree(b) }
    if (df) { if (df.map) df.map.dispose(); df.dispose() }
    if (it.mir) { this.scene.remove(it.mir); it.mir = null }
    it.body = {}; it.back = {}; it.pairs = []; it.mirSkin = null; it.stand = null; it.lid = null; it.caseDisc = null; this.hideIt(it);
  }
  /* 滑远了的游戏把贴图还给显卡，库再大显存也不会一直涨 */
  private sweep(now: number) {
    if (now - this.sweepT < 2000) return; this.sweepT = now; const n = this.F.length;
    for (const it of this.items) {
      if (it.vis || !Object.keys(it.body).length) continue; const j = this.fi.get(it.g.i);
      let d = j === undefined ? 1e9 : j - this.pos; if (this.lay === "ring" && j !== undefined) d -= n * Math.round(d / n);
      if (Math.abs(d) > 30) this.release(it.g);
    }
  }

  /* ---------- 摆放 ---------- */
  private fitD(wn: number, hn: number) { return Math.max(hn / (2 * TAN), wn / (2 * TAN * this.camera.aspect)) }
  private ringSlots(n: number) { return Math.max(1, Math.min(n, 14)) }
  private ringR(n: number, D: Dim) { const s = this.ringSlots(n); return s < 3 ? 1.6 : Math.max(1.6, (D.w + .22) / (2 * Math.sin(PI / s))) }
  private camGoal(D: Dim) {
    const h = D.h, f = this.scene.fog as T.Fog, cg = this.cg;
    if (this.lay === "row") { const C = D.w * .8 + .1, d = clamp(this.fitD(2 * C + D.w * .7, h * 1.9), 3, 10); cg.p.set(0, h * .55 + d * .13, d); cg.l.set(0, h * .46, 0); f.near = d + 2; f.far = d + 12 }
    else if (this.lay === "ring") { const R = this.ringR(this.F.length, D), d = clamp(this.fitD(D.w * 2.7, h * 2.2), 3.4, 11); cg.p.set(0, h * 1.1 + d * .3, d); cg.l.set(0, h * .38, -R * .45); f.near = d + R * .6; f.far = d + 2 * R + 7 }
    else { const d = clamp(this.fitD(D.w * 1.8 + .6, h * 2.25), 3.2, 11); cg.l.set(h * .3, h * .5, .05); cg.p.set(cg.l.x - .76 * d, cg.l.y + .43 * d, cg.l.z + .49 * d); f.near = d + 1; f.far = d + 9 }
  }
  private shp(o: Pose, x: number, z: number, y: number, sx: number, sz: number, op: number) { Object.assign(o.sh, { x, z, y, sx, sz, o: op }) }
  /* 横排：中间那款正对你，两边的侧过去排成一排 */
  private poseRow(d: number, D: Dim, o: Pose) {
    const s = Math.sign(d), a = Math.abs(d), t = sm(Math.min(a, 1)), C = D.w * .8 + .1, K = D.w * .28;
    const x = s * (t * C + Math.max(0, a - 1) * K), z = -t * .55 - Math.max(0, a - 1) * .04, ry = -s * t * .85;
    o.p.set(x, 0, z); o.q.setFromAxisAngle(AX.y, ry); o.s = 1; o.vis = a <= 6.5; o.mir = a <= 4.5; this.shp(o, x, z, ry, D.w * 1.1, D.t + .32, .55);
  }
  /* 环形：最多 14 个位置围成一圈，多出来的从圈背后淡入淡出 */
  private poseRing(d: number, D: Dim, n: number, o: Pose) {
    const s = this.ringSlots(n), R = this.ringR(n, D), a = d * 2 * PI / s, sc = n > s ? sm(clamp(s / 2 - Math.abs(d), 0, 1)) : 1;
    const x = R * Math.sin(a), z = R * Math.cos(a) - R; o.p.set(x, 0, z); o.q.setFromAxisAngle(AX.y, a); o.s = sc; o.vis = sc > .01; o.mir = Math.abs(a) < 1.4; this.shp(o, x, z, a, D.w * 1.1, D.t + .32, .5 * sc);
  }
  /* 多米诺：前面翻过的一片片靠在一起，当前这款立起来、往上抬一点。所有片都平行，当前这片只抬不转，免得穿插 */
  private poseDom(d: number, D: Dim, o: Pose) {
    const TH = Math.acos(Math.min(.98, (D.t + .012) / D.dg)), lean = TH * sm(clamp(-d, 0, 1)), up = sm(clamp(1 - Math.abs(d) * 1.8, 0, 1)), px = d * D.dg - D.t / 2;
    this.Q1.setFromAxisAngle(AX.z, lean); this.Q2.setFromAxisAngle(AX.y, -PI / 2); o.q.multiplyQuaternions(this.Q1, this.Q2);
    const sc = d < -2.5 ? sm(clamp(d + 3.5, 0, 1)) : 1;
    this.V1.set(D.t / 2, 0, 0).applyQuaternion(this.Q1);
    o.p.set(px + this.V1.x, this.V1.y + up * D.h * (this.skin === "disc" ? .36 : .22), this.V1.z); o.s = sc; o.vis = d > -3.5 && d < 11; o.mir = d > -2 && d < 6;
    const sl = Math.sin(lean); this.shp(o, px + D.t / 2 - sl * D.h * .45, 0, 0, D.t + .25 + sl * D.h * .85, D.w * 1.05, .45 * (1 - up * .6) * sc);
  }
  /* 拿近看：放到镜头正前方，慢慢左右晃，可以拖着转 */
  private poseInsp(D: Dim, o: Pose) {
    const op = ease(this.open), isCase = this.skin === "case", wE = D.w * (isCase ? 1 + op * 1.02 : 1), cam = this.camera;
    const dI = Math.max(D.h * 1.6 / (2 * TAN), wE * 1.3 / (2 * TAN * cam.aspect));
    this.V1.set(0, 0, -1).applyQuaternion(cam.quaternion);
    if (this.ryTo !== null) { this.ry += (this.ryTo - this.ry) * .14; this.lastRot = performance.now() / 1000; if (Math.abs(this.ryTo - this.ry) < .004) { this.ry = this.ryTo; this.ryTo = null } }
    this.Q1.setFromAxisAngle(AX.y, this.ry + Math.sin(this.sw * .7) * .55); this.Q2.setFromAxisAngle(AX.x, this.rx); o.q.copy(cam.quaternion).multiply(this.Q1).multiply(this.Q2);
    this.V2.set(isCase ? -op * D.w * .5 : 0, D.h / 2, 0).applyQuaternion(o.q); o.p.copy(this.camP).addScaledVector(this.V1, dI).sub(this.V2);
    o.s = 1; o.vis = true; o.mir = false; this.shp(o, o.p.x, o.p.z, 0, 1, 1, 0);
  }
  private hideIt(it: Item) {
    if (!it.vis && !it.grp.visible && !it.sh.visible) return;
    it.vis = false; it.grp.visible = false; it.sh.visible = false; if (it.mir) it.mir.visible = false;
  }
  private apply(it: Item, o: Pose, k: number, isCur: boolean) {
    if (!o.vis) { this.hideIt(it); return }
    if (it.mirSkin !== this.skin) this.ensureBody(it);
    if (!it.vis || it.p.distanceToSquared(o.p) > 16) { it.p.copy(o.p); it.q.copy(o.q); it.s = o.s; Object.assign(it.shp, o.sh) }
    else { it.p.lerp(o.p, k); it.q.slerp(o.q, k); it.s += (o.s - it.s) * k; for (const key of Object.keys(o.sh) as (keyof Shadow)[]) it.shp[key] += (o.sh[key] - it.shp[key]) * k }
    it.vis = true;
    if (it.stand) it.stand.visible = this.lay !== "domino" && !(this.insp && isCur);
    if (it.lid) it.lid.rotation.y = isCur ? -2.45 * ease(this.open) : 0;
    const g = it.grp; g.visible = true; g.position.copy(it.p); g.quaternion.copy(it.q); g.scale.setScalar(Math.max(.001, it.s)); g.updateMatrixWorld(true);
    const sh = it.sh, sp = it.shp; sh.visible = sp.o > .01;
    if (sh.visible) { sh.position.set(sp.x, .003, sp.z); sh.rotation.y = sp.y; sh.scale.set(sp.sx * it.s, sp.sz * it.s, 1); sh.material.opacity = sp.o }
    const m = it.mir!; m.visible = o.mir && !(this.insp && isCur);
    if (m.visible) {
      for (const [a, b] of it.pairs) { b.position.copy(a.position); b.quaternion.copy(a.quaternion); b.scale.copy(a.scale); b.visible = a.visible }
      m.matrix.multiplyMatrices(this.RM, g.matrixWorld); m.matrixWorldNeedsUpdate = true;
    }
  }
  private layout(dt: number) {
    const n = this.F.length, D = SK[this.skin], k = 1 - Math.exp(-dt * 13), kc = this.started ? 1 - Math.exp(-dt * 6) : 1; this.started = true;
    this.camGoal(D); this.camP.lerp(this.cg.p, kc); this.camL.lerp(this.cg.l, kc);
    const cam = this.camera; cam.position.copy(this.camP); cam.lookAt(this.camL); cam.updateMatrixWorld();
    this.floor.position.set(this.camL.x, 0, this.camL.z);
    this.amp += ((this.insp && performance.now() / 1000 - this.lastRot > 2.5 ? 1 : 0) - this.amp) * (1 - Math.exp(-dt * 2)); this.sw += dt * this.amp;
    this.open += (this.openGoal - this.open) * (1 - Math.exp(-dt * 4.5));
    for (const it of this.items) {
      const j = this.fi.get(it.g.i); if (j === undefined || !n) { this.hideIt(it); continue }
      let d = j - this.pos; if (this.lay === "ring") d -= n * Math.round(d / n); const isCur = j === this.cur;
      if (this.insp && isCur) this.poseInsp(D, this.P); else if (this.lay === "row") this.poseRow(d, D, this.P); else if (this.lay === "ring") this.poseRing(d, D, n, this.P); else this.poseDom(d, D, this.P);
      this.apply(it, this.P, k, isCur);
    }
  }
  private curIdx() { const n = this.F.length; if (!n) return 0; const r = Math.round(this.pos); return this.lay === "ring" ? mod(r, n) : clamp(r, 0, n - 1) }
  private physics(dt: number) {
    if (!this.F.length) return;
    if (!this.drag.on) { this.pos += (this.goal - this.pos) * (1 - Math.exp(-dt * 7.5)); if (Math.abs(this.goal - this.pos) < 5e-4) this.pos = this.goal }
    const c = this.curIdx(); if (c !== this.cur) { this.cur = c; if (this.insp) this.exitInspect(); this.ev.onCur(c) }
  }
  private frame = (now: number) => {
    if (!this.alive) return;
    const t = now / 1000, dt = Math.min(.05, this.last ? t - this.last : .016); this.last = t;
    this.physics(dt); this.layout(dt); this.renderer.render(this.scene, this.camera); this.sweep(now);
    this.raf = requestAnimationFrame(this.frame);
  };

  /* ---------- 拖拽和点选 ---------- */
  private bind() {
    const c = this.canvas, on = <K extends keyof HTMLElementEventMap>(t: K, f: (e: HTMLElementEventMap[K]) => void, o?: AddEventListenerOptions) => { c.addEventListener(t, f as EventListener, o); this.off.push(() => c.removeEventListener(t, f as EventListener, o)) };
    on("pointerdown", e => this.onDown(e)); on("pointermove", e => this.onMove(e)); on("pointerup", e => this.onUp(e)); on("pointercancel", e => this.onUp(e));
    on("wheel", e => {
      if (this.insp) return; if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) && !e.shiftKey) return; e.preventDefault();
      this.wAcc += e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX; if (Math.abs(this.wAcc) > 40) { this.step(Math.sign(this.wAcc)); this.wAcc = 0 }
    }, { passive: false });
    const lost = (e: Event) => { e.preventDefault(); this.ev.onLost() };
    c.addEventListener("webglcontextlost", lost); this.off.push(() => c.removeEventListener("webglcontextlost", lost));
  }
  private pxu() { return this.lay === "domino" ? clamp(this.SW * .14, 46, 80) : clamp(this.SW * .31, 110, 230) }
  private pick(e: PointerEvent) {
    const r = this.canvas.getBoundingClientRect(), w = r.width || this.SW, h = r.height || this.SH;
    this.ndc.set((e.clientX - r.left) / w * 2 - 1, -((e.clientY - r.top) / h) * 2 + 1); this.ray.setFromCamera(this.ndc, this.camera);
    const hits = this.ray.intersectObjects(this.items.filter(it => it.vis).map(it => it.grp), true);
    const shown = (o: T.Object3D | null) => { while (o) { if (!o.visible) return false; o = o.parent } return true };
    for (const hit of hits) {
      if (!shown(hit.object)) continue; let o: T.Object3D | null = hit.object;
      while (o && o.userData.gi === undefined) o = o.parent;
      if (o) { const j = this.fi.get(o.userData.gi as number); if (j !== undefined) return j }
    }
    return -1;
  }
  private onDown(e: PointerEvent) {
    if (e.button !== undefined && e.button > 0) return; const d = this.drag;
    Object.assign(d, { down: true, on: false, ax: null, x: e.clientX, lx: e.clientX, y: e.clientY, ly: e.clientY, hist: [[performance.now(), this.pos]] });
    try { this.canvas.setPointerCapture(e.pointerId) } catch { /* 有些浏览器不支持 */ }
  }
  private onMove(e: PointerEvent) {
    const d = this.drag; if (!d.down) return; const dx = e.clientX - d.lx, dy = e.clientY - d.ly; d.lx = e.clientX; d.ly = e.clientY;
    if (!d.on) {
      const tx = e.clientX - d.x, ty = e.clientY - d.y; if (Math.hypot(tx, ty) < 7) return; d.ax = Math.abs(tx) >= Math.abs(ty) ? "x" : "y";
      if (!this.insp && d.ax === "y") { d.down = false; return }
      d.on = true; this.canvas.classList.add("grab");
    }
    if (this.insp) { this.ryTo = null; this.ry += dx * .011; this.rx = clamp(this.rx + dy * .007, -1, 1); this.lastRot = performance.now() / 1000; return }
    this.pos -= dx / this.pxu(); if (this.lay !== "ring") this.pos = clamp(this.pos, -.45, this.F.length - .55);
    const now = performance.now(); d.hist.push([now, this.pos]); while (d.hist.length > 2 && now - d.hist[0]![0] > 120) d.hist.shift();
  }
  private onUp(e: PointerEvent) {
    const d = this.drag; if (!d.down) return; d.down = false; this.canvas.classList.remove("grab");
    if (!d.on) { if (e.type === "pointerup") this.tap(this.pick(e)); return }
    d.on = false; if (this.insp) return;
    const a = d.hist[0]!, b = d.hist[d.hist.length - 1]!, sec = (b[0] - a[0]) / 1000, v = sec > 0 ? (b[1] - a[1]) / sec : 0;
    let goal = Math.round(this.pos + clamp(v, -30, 30) * .28); if (this.lay !== "ring") goal = clamp(goal, 0, this.F.length - 1); this.goal = goal;
  }
  private tap(j: number) {
    if (this.insp) { if (j === this.cur) { if (this.skin === "case") this.setOpen(!this.openGoal) } else this.exitInspect(); return }
    if (j < 0) return;
    if (j === this.cur && Math.abs(this.pos - this.goal) < .3) this.enterInspect(); else this.goTo(j);
  }
}
