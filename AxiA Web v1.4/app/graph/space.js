// The map as a space: the same nodes as before (s.nodes from Graph's rebuild), drawn on a 2D canvas
// with a small projection of our own (no 3D library). Two views of one space:
//   3D  the map's disc seen at an angle, in perspective
//   2D  the same disc seen from straight above
// Mouse: drag an image (or a tag) to move it; wheel to zoom; double-click to reset the view.
// 2D: drag empty space (or right-drag) to move the map.
// 3D moves as lovelace-research.com/space does (its values, read from its code): drag empty space to
// turn the cloud any way (0.008 rad a pixel), and it glides on after you let go (×0.92 every 16 ms);
// left alone for 1.6 s it turns slowly by itself (once round in 66.7 s); the pointer tilts the view up
// to 3° (eased over 140 ms); the perspective is mild (the eye 3.2 radii away). Shift-, right- or
// middle-drag, or two fingers on a trackpad, move it. Each reference sits by three qualities read from
// its tags (lib/graph/axes.js, chosen in Display settings), on thin axes named at both ends. On entering
// 3D the references fly from their 2D places to these while the camera comes down to the side.
// Switching between them glides (the space flattens or opens up), it doesn't cut.
//
// What it shows (AxiA's own map, laid out as the 2D map always was): the lens (AxiA symbol or project)
// in the centre, its tags evenly round it in a ring, and the references spread evenly round the tags
// they have by the same force layout (lib/graph/layout.js), so the whole map is a round, even disc.
// Faint lines link each reference to its tags and light up when you point at it.
// When it opens it simply fades in. The opening film (app/Opening.js) plays before it and holds it
// (s.holdIntro) until the film hands over.
import { sizeOf } from "@/lib/graph/thumbs";
import { step, SETTLED } from "@/lib/graph/layout";
import { MOVE, SPRITE, sprite as spriteOf } from "./motion";
import { AXES_DEFAULT, axisOf, placeOn } from "@/lib/graph/axes";

const HUB_R = 300;      // world units: how far the tags sit from the centre
const CAM_D = 1250;     // world units: camera distance in 3D
const CARD = 30;        // world units: a reference's side
const HUB = 15;         // world units: a tag circle's radius
const CENTRE = 34;      // world units: the centre image's side
const PITCH = -0.42, PITCH_MIN = -1.5, PITCH_MAX = -0.12; // looking at the stack from low on the side (about 24°), so its levels read as steps; never from below
const PITCH_TOP = -1.32;  // where the camera starts as 3D opens: from above, then it comes down to PITCH
const RISE_MS = 900;      // the references rising to their heights as 3D opens (lower levels first)
const YAW = 0;           // facing the disc square on, the ring's top tag at the top
const ZOOM_MIN = 0.55, ZOOM_MAX = 3;
const SWAY = 0.16, SWAY_MS = 1400; // rad, ms: the disc sways once, the first time 3D opens, to show it turns
const LEVEL = 62;       // world units: one step up the 3D stack (at least; it grows so the cloud is as tall as it is wide)
// Lovelace's 3D space
const TURN_PX = 0.008;          // rad per pixel dragged
const GLIDE = 0.92;             // speed kept every 16 ms after letting go
const IDLE_MS = 1600, SPIN = (2 * Math.PI) / 66700; // left alone this long, it turns this much per ms
const TILT = (3 * Math.PI) / 180, TILT_MS = 140;    // the pointer tilts the view up to 3°
const EYE = 3.2;                // the eye's distance, in cloud radii (mild perspective)
const FADE_S = 1.0;     // the map fading in when it opens

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeOut = (v) => 1 - (1 - v) ** 3;
const easeInOut = (v) => (v < 0.5 ? 4 * v * v * v : 1 - (-2 * v + 2) ** 3 / 2);
const lerp = (a, b, t) => a + (b - a) * t;
// The 3D ⇄ 2D move: a slow start, a long soft landing; the outside sets off a little after the
// middle, so the disc stretches as it goes and gathers as it lands.
const MOVE_MS = 760, CASCADE_MS = 180;
const TURN_CURSOR = `url("data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12a7 7 0 1 1-2.05-4.95" stroke="#000" stroke-width="4"/><path d="M19 4.5v3.5h-3.5" stroke="#000" stroke-width="4"/><path d="M19 12a7 7 0 1 1-2.05-4.95" stroke="#fff" stroke-width="1.8"/><path d="M19 4.5v3.5h-3.5" stroke="#fff" stroke-width="1.8"/></g></svg>')}") 12 12, grab`;
const lerp3 = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t) });
const len3 = (v) => Math.hypot(v.x, v.y, v.z);
const ORIGIN = { x: 0, y: 0, z: 0 };
// 3×3 rotations, row-major. rotX / rotY as the old pitch / yaw (screen y down, depth into the screen).
const rotX = (a) => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, -s, 0, s, c]; };
const rotY = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; };
const mul = (A, B) => { const o = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]; return o; };
function orthonormal(M) { // keeps a matrix a pure rotation after many small turns
  let a = [M[0], M[1], M[2]], b = [M[3], M[4], M[5]];
  const n = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
  a = n(a); const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; b = n([b[0] - d * a[0], b[1] - d * a[1], b[2] - d * a[2]]);
  const c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  return [...a, ...b, ...c];
}
const smoother = (t) => t * t * t * (t * (6 * t - 15) + 10);

// Stable random numbers per node, so a reference keeps its place between visits.
function rng(seed) {
  let h = 2166136261;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), h | 1); h ^= h + Math.imul(h ^ (h >>> 7), h | 61);
    return ((h ^ (h >>> 14)) >>> 0) / 4294967296;
  };
}
const randDir = (r) => {
  const u = r() * 2 - 1, a = r() * Math.PI * 2, s = Math.sqrt(1 - u * u);
  return { x: s * Math.cos(a), y: u, z: s * Math.sin(a) };
};

// Where everything goes: { info: Map(node -> {T}), centre, hubs, refs, R }. The disc lies flat
// (x, z); y gives it a little depth. moved: positions the user dragged things to (kept, pinned).
export function layout(nodes, centre, moved = new Map()) {
  centre = centre && nodes.includes(centre) ? centre : null;
  const hubs = nodes.filter((n) => n.hub && n !== centre && !n.center);
  const refs = nodes.filter((n) => !n.hub && n !== centre);
  const ring = Math.max(300, 60 * Math.sqrt(refs.length)); // as the 2D map: the ring as wide as the cloud gets
  const sh = new Map();
  hubs.forEach((h, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / Math.max(1, hubs.length);
    sh.set(h, { x: ring * Math.cos(a), y: ring * Math.sin(a), vx: 0, vy: 0, hub: true, pinned: true });
  });
  if (centre) sh.set(centre, { x: 0, y: 0, vx: 0, vy: 0, hub: true, pinned: true, parents: hubs.map((h) => sh.get(h)) });
  for (const n of refs) {
    const r = rng(n.id), ps = (n.parents ?? []).map((p) => sh.get(p)).filter(Boolean);
    const m = ps.reduce((a, p) => ({ x: a.x + p.x / ps.length, y: a.y + p.y / ps.length }), { x: 0, y: 0 });
    sh.set(n, { x: m.x * 0.8 + (r() - 0.5) * 90, y: m.y * 0.8 + (r() - 0.5) * 90, vx: 0, vy: 0, parents: ps });
  }
  for (const [n, p] of moved) { const o = sh.get(n); if (o) Object.assign(o, { x: p.x, y: p.z, pinned: true }); }
  const state = { nodes: [...sh.values()], heat: 1, dragged: null };
  for (let k = 0; k < 420 && step(state, SIM); k++);
  const info = new Map();
  let R = ring;
  for (const [n, o] of sh) {
    const lift = n.hub || n === centre ? 0 : (rng(n.id + "y")() - 0.5) * 70; // a little depth in 3D
    const T = { x: o.x, y: lift, z: o.y };
    R = Math.max(R, Math.hypot(T.x, T.z));
    info.set(n, { T });
  }
  return { info, centre, hubs, refs, R, sim: { state, sh } }; // sim: kept, so a drag can pull the rest along
}
const SIM = { spread: 400, hubGap: () => 150 };

// canvas: the map's canvas. s: the map state (nodes, mouse...). opts: { color(cssVar), tune(), picked(),
// covered() -> {top, bottom}, onOpen(entry), onHub(hub), onEmpty() }.
export function createSpace(canvas, s, opts) {
  const v = { yaw: YAW, pitch: PITCH, zoom: 1, vyaw: 0, vpitch: 0, lx: 0, ly: 0, px: 0, pz: 0, ox: 0, oy: 0, M: mul(rotX(PITCH), rotY(YAW)), vel: [0, 0], tilt: [0, 0], tiltT: [0, 0] }; // px/pz: 3D pan; ox/oy: screen offset (px) centring the stack
  let fitO = { x: 0, y: 0 };               // the offset that centres the whole stack (fit3d)
  let rise = null;                         // 3D opening up: { start, pitchFrom, sway }
  let swayed = false;                      // the one-time sway has played
  let fly = null, frameN = 0;                          // double-click: gliding back to the starting view { from, start }
  let spinning = false;                    // turning by itself (left alone)
  let hoverLv = null, soloLv = null;       // the level disc under the mouse / the level shown alone
  let lastSig = "", lastL = null, lastChange = 0, lastDraw = 0, panelW = 0, panelFor = 0; // idle: skip redrawing an unchanged picture
  const flatCam = { zoom: 1, x: 0, y: 0 }; // 2D: zoom, and the world point in the middle
  let flatT = 0, flatWant = 0;             // 0 = 3D, 1 = 2D, eased between
  let fitted = false;                      // the 3D zoom has been fitted to this layout
  let flip = null;                         // the 3D ⇄ 2D move in progress: { from, to, start }
  let dotShown = null, cornerShown = null; // Display sizes, gliding to a new setting rather than jumping
  const hoverAmt = new Map();              // node -> { x, v }: how far its hover enlargement is (springy)
  let L = null, lastNodes = null, lastHubs = "", wasOn = false, wantPlay = false;
  let intro = null;                        // the fade-in playing: { start }
  let born = new Map();                    // node -> time it joined later (fades in by itself)
  const cur = new Map();                   // node -> current position (eases toward its target)
  const moved = new Map();                 // node -> where the user dragged it ({x, z})
  let lastTouch = 0, prevT = performance.now(), hover = null, drag = null, pinch = null, cam = null;
  const fingers = new Map();

  function play() { intro = { start: performance.now() }; born = new Map(); wantPlay = false; v.vyaw = v.vpitch = 0; v.vel = [0, 0]; }
  function reset() {
    Object.assign(v, { yaw: YAW, pitch: PITCH, zoom: 1, vyaw: 0, vpitch: 0, px: 0, pz: 0, vel: [0, 0] });
    fly = { from: v.M, start: performance.now() }; // glides back (650 ms), as Lovelace's double-click
    fit3d(); soloLv = null;
    Object.assign(flatCam, { zoom: 1, x: 0, y: 0 });
    lastTouch = 0;
  }
  const clampPitch = (p) => Math.max(PITCH_MIN, Math.min(PITCH_MAX, p));
  // 3D height: the disc gets a meaning upward. "match": a reference stands one step higher for each
  // of the view's tags it has, so the stack rises to a peak at the centre — the closest matches on
  // top, around the AxiA symbol; the tags themselves are the ring on the floor. "newest": oldest on
  // the floor, newest on top. Levels (with their labels) are drawn as rings in 3D. 2D ignores height.
  // 3D: each reference sits by what it looks like. The three axes are qualities with two opposite
  // ends (Simple ↔ Complex, Dark ↔ Light …, lib/graph/axes.js), read from its fixed tags, chosen in
  // Display settings; or "Tags in common" / "Newest". Its tags sit amid their references, the lens
  // (AxiA symbol or project) in the middle. 2D ignores this and shows the tag map as before.
  let hFor = null, hgt = new Map(), levels = [], P3 = new Map(), axesNow = null, S3 = 1;
  let midY = 0, maxH = 1; // (the old stack's middle and height; the cloud turns about its centre now)
  function heights(ax) {
    const want = { ...AXES_DEFAULT, ...(ax && typeof ax === "object" ? ax : {}) }, key = `${want.x}|${want.y}|${want.z}`;
    if (hFor && hFor.L === L && hFor.key === key) return;
    hFor = { L, key }; P3 = new Map(); hgt = new Map(); levels = [];
    if (!L) return;
    axesNow = { x: axisOf(want.x), y: axisOf(want.y), z: axisOf(want.z) };
    const refs = [...L.info.keys()].filter((n) => !n.hub && n !== L.centre);
    const time = (n) => Date.parse(String(n.entry?.added ?? "").replace(" ", "T")) || 0;
    const ts = refs.map(time).filter(Boolean), t0 = ts.length ? Math.min(...ts) : 0, t1 = ts.length ? Math.max(...ts) : 0;
    const maxK = Math.max(1, ...refs.map((n) => n.parents?.length ?? 1));
    const val = (a, n) => a.from === "match" ? (maxK > 1 ? (((n.parents?.length ?? 1) - 1) / (maxK - 1)) * 2 - 1 : 0)
      : a.from === "time" ? (t1 > t0 ? ((time(n) || t0) - t0) / (t1 - t0) * 2 - 1 : 0)
      : placeOn(a, n.entry?.tags);
    S3 = L.R * 0.95;
    // Each axis spans the images shown: the simplest of them at one end, the most complex at the other
    // (by rank, so a few extremes don't squash the rest into the middle). An image with none of an
    // axis's tags sits in its middle. The lens (AxiA symbol or project) is placed the same way.
    const pts = L.centre?.entry ? [...refs, L.centre] : refs;
    const q3 = new Map(pts.map((n) => [n, [0, 0, 0]]));
    ["x", "y", "z"].forEach((k, ai) => {
      const vals = pts.map((n) => [n, val(axesNow[k], n)]).filter(([, x]) => x != null).sort((a, b) => a[1] - b[1]);
      for (let i = 0; i < vals.length; ) { // ties share their average rank
        let j = i; while (j + 1 < vals.length && vals[j + 1][1] === vals[i][1]) j++;
        const r = vals.length > 1 ? ((i + j) / 2 / (vals.length - 1)) * 2 - 1 : 0;
        for (let m = i; m <= j; m++) q3.get(vals[m][0])[ai] = r;
        i = j + 1;
      }
    });
    const pos = pts.map((n) => { const q = q3.get(n), r = rng(n.id + "3"); return { n, x: q[0] * S3 + (r() - 0.5) * 8, y: -q[1] * S3 + (r() - 0.5) * 8, z: q[2] * S3 + (r() - 0.5) * 8 }; });
    // cards with the same tags would sit on one spot: they push each other apart until they just
    // clear, so a spot reads as a group of pictures, not a pile
    const gap = CARD * 2.1, it = pos.length > 400 ? 14 : 36;
    for (let k = 0; k < it; k++) {
      let moved = false;
      for (let i = 0; i < pos.length; i++) for (let j = i + 1; j < pos.length; j++) {
        const A = pos[i], B = pos[j], dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z, d = Math.hypot(dx, dy, dz);
        if (d >= gap) continue;
        const f = ((gap - d) / (d || 1)) * 0.5; moved = true;
        A.x -= dx * f; A.y -= dy * f; A.z -= dz * f; B.x += dx * f; B.y += dy * f; B.z += dz * f;
      }
      if (!moved) break;
    }
    // the cloud's own middle is the middle of the space (the axes cross there)
    const cxm = pos.reduce((a, o) => a + o.x, 0) / (pos.length || 1), cym = pos.reduce((a, o) => a + o.y, 0) / (pos.length || 1), czm = pos.reduce((a, o) => a + o.z, 0) / (pos.length || 1);
    for (const o of pos) P3.set(o.n, { x: o.x - cxm, y: o.y - cym, z: o.z - czm });
    for (const h of L.hubs) { // a tag sits amid its references
      const ks = (h.kids ?? []).map((k) => P3.get(k)).filter(Boolean);
      P3.set(h, ks.length ? { x: ks.reduce((a, b) => a + b.x, 0) / ks.length, y: ks.reduce((a, b) => a + b.y, 0) / ks.length, z: ks.reduce((a, b) => a + b.z, 0) / ks.length } : { x: 0, y: 0, z: 0 });
    }
    if (L.centre && !P3.has(L.centre)) P3.set(L.centre, { x: 0, y: 0, z: 0 });
  }
  function levelOf() { return null; }
  // how far each reference has gone to its place (0 → 1) while 3D opens: the middle first, the outside last
  const risen = (n, now) => {
    if (!rise) return 1;
    const Q = P3.get(n), far = Q ? clamp01(Math.hypot(Q.x, Q.y, Q.z) / (S3 * 1.2)) : 0;
    return MOVE(clamp01((now - rise.start - 260 * far) / RISE_MS));
  };
  // where a node is drawn: its 2D map place, or (in 3D) its place by the axes; between them while switching
  const target = (n, now, full) => {
    const T = L.info.get(n).T, Q = P3.get(n);
    if (!Q) return T;
    const g = full ? 1 : (1 - flatT) * (now == null ? 1 : risen(n, now));
    return g >= 1 ? Q : { x: T.x + (Q.x - T.x) * g, y: T.y * (1 - g) + Q.y * g, z: T.z + (Q.z - T.z) * g };
  };

  // 3D: zoom so the whole disc (every card, with a margin) fits the free part of the screen, as big as
  // it can be. Run when the 3D view is set up: on switching to it, and on reset.
  function fit3d() {
    if (!L || !canvas.clientWidth) return;
    const keep = { zoom: v.zoom, px: v.px, pz: v.pz }, held = intro;
    v.zoom = 1; v.px = v.pz = 0; v.ox = v.oy = 0; intro = null;
    const c = { ...camera(), f: 0, flip: null };
    intro = held;
    // the cloud turns every way, so it is fitted by its sphere: as big as it can be while any side
    // of it still fits the free part of the screen
    heights(opts.tune().axes);
    let rad = 1;
    for (const n of L.info.keys()) { const T = target(n, null, true); rad = Math.max(rad, Math.hypot(T.x, T.y - midY, T.z)); }
    const cov = opts.covered(), free = Math.max(120, c.h - cov.top - cov.bottom);
    const k = (c.s3 * EYE) / (EYE - 1); // scale at the nearest point of the sphere
    v.zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, (Math.min(c.w * 0.9, free * 0.92) / 2) / ((rad + CARD) * k) * 1.3));
    if (!Number.isFinite(v.zoom)) { Object.assign(v, keep); return; }
    fitO = { x: 0, y: 0 };
    v.ox = fitO.x; v.oy = fitO.y;
  }
  // How present a node is (0..1): fading in when the map opens, or when it joins later.
  // After the opening: its lines are already in place (the opening drew them); the tags swell in
  // one after another round the ring. (s after the hand-over)
  const hubAt = (n) => 0.05 + 0.07 * Math.max(0, L?.hubs.indexOf(n) ?? 0);
  function presence(n, now) {
    if (intro?.handover) return n.hub && n !== L?.centre ? easeOut(clamp01(((now - intro.start) / 1000 - hubAt(n)) / 0.45)) : 1; // the opening's cards are already there
    const b = born.get(n);
    if (b != null) return easeOut(clamp01((now - b) / 700));
    return intro ? easeOut(clamp01((now - intro.start) / 1000 / FADE_S)) : 1;
  }

  // ---------- projection: 3D, 2D, and between ----------
  function camera() {
    const w = canvas.clientWidth, h = canvas.clientHeight, cov = opts.covered();
    const free = Math.max(120, h - cov.top - cov.bottom);
    const R = L?.R ?? HUB_R, base = (0.46 * Math.min(w, free)) / R;
    let zoom = v.zoom;
    if (intro && !intro.handover) zoom *= lerp(0.94, 1, easeInOut(clamp01((performance.now() - intro.start) / 1000 / (FADE_S * 1.6))));
    const D = EYE * R; // the eye, EYE radii away
    return {
      w, h, cx: w / 2, cy: cov.top + free / 2, f: flatT, flip, R, D,
      s3: (base * zoom * (D + R)) / D, s2: base * flatCam.zoom,
      M: mul(mul(rotX(-v.tilt[1]), rotY(v.tilt[0])), v.M), // the pointer's tilt on top of the turn
    };
  }
  function project(p, c) {
    const px = p.x - v.px, py = p.y - midY, pz = p.z - v.pz, M = c.M;
    const x1 = M[0] * px + M[1] * py + M[2] * pz, y2 = M[3] * px + M[4] * py + M[5] * pz, z2 = M[6] * px + M[7] * py + M[8] * pz;
    const k3 = (c.D / Math.max(c.D * 0.25, c.D + z2)) * c.s3;
    let f = c.f;
    if (c.flip) { // each point a little behind the one nearer the middle
      const lag = CASCADE_MS * clamp01(Math.hypot(p.x, p.z) / (c.R * 1.2));
      f = lerp(c.flip.from, c.flip.to, MOVE(clamp01((performance.now() - c.flip.start - lag) / MOVE_MS)));
    }
    const ax = c.cx + v.ox + x1 * k3, ay = c.cy + v.oy + y2 * k3;
    if (f <= 0) return { x: ax, y: ay, k: k3, z: z2 };
    const fx = c.cx + (p.x - flatCam.x) * c.s2, fy = c.cy + (p.z - flatCam.y) * c.s2; // (2D ignores height) // 2D: the disc from above
    return { x: lerp(ax, fx, f), y: lerp(ay, fy, f), k: lerp(k3, c.s2, f), z: z2 * (1 - f) };
  }

  // ---------- frame ----------
  function frame() {
    const now = performance.now(), dt = Math.min(0.05, (now - prevT) / 1000);
    prevT = now;
    const ctx = canvas.getContext("2d"), dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = w * dpr; canvas.height = h * dpr; }

    // The shown nodes changed: lay out again. A new lens or new tags fades the map in again; single
    // new references fade in by themselves.
    if (s.nodes !== lastNodes) {
      const before = L ? new Set(L.info.keys()) : null;
      for (const n of [...moved.keys()]) if (!s.nodes.includes(n)) moved.delete(n);
      L = layout(s.nodes, s.centre, moved);
      lastNodes = s.nodes;
      const hubsKey = L.hubs.map((n) => n.id).join("|") + "#" + (L.centre?.id ?? "");
      if (!wasOn || hubsKey !== lastHubs || !before) { wantPlay = true; fitted = false; }
      else for (const n of L.info.keys()) if (!before.has(n)) born.set(n, now);
      lastHubs = hubsKey;
    }
    if (!L || s.holdIntro) return; // the opening film is on top: laid out, waiting
    // a drag warms the layout: what hangs on the dragged tag follows on its springs, then settles
    if (L.sim.state.heat > SETTLED) {
      step(L.sim.state, SIM); step(L.sim.state, SIM);
      for (const [n, o] of L.sim.sh) { const I = L.info.get(n); if (I && n !== drag?.node) I.T = { x: o.x, y: I.T.y, z: o.y }; }
    }
    if (!wasOn) { wasOn = true; wantPlay = true; }
    if (!fitted) { fit3d(); fitted = true; }
    if (wantPlay && (L.hubs.length || L.refs.length)) play();
    if (intro && now - intro.start > (intro.handover ? 2600 : FADE_S * 1600)) intro = null;
    // Nothing moving and nothing changed: keep the last picture instead of redrawing ~1,000 cards and
    // their lines 60 times a second (that is what made the page heavy). A slow heartbeat (4 a second)
    // still picks up photos that finish loading.
    {
      const tn = opts.tune(), pk = opts.picked();
      const sig = `${w}x${h}@${dpr}|${tn.dot}|${tn.hover}|${tn.corner}|${JSON.stringify(tn.axes ?? "")}|${pk?.id ?? ""}|${s.mouse ? `${s.mouse.x},${s.mouse.y}` : "-"}|${flatWant}|${soloLv?.label ?? ""}|${v.M.map((x) => x.toFixed(4)).join(",")},${v.tilt[0].toFixed(4)},${v.tilt[1].toFixed(4)},${v.zoom.toFixed(4)},${v.px.toFixed(1)},${v.pz.toFixed(1)}|${flatCam.zoom.toFixed(4)},${flatCam.x.toFixed(1)},${flatCam.y.toFixed(1)}`;
      const busy = intro || flip || rise || drag || pinch || hoverAmt.size || born.size || L.sim.state.heat > SETTLED || fly || spinning || Math.abs(v.vel[0]) + Math.abs(v.vel[1]) > 1e-4 || Math.abs(v.tiltT[0] - v.tilt[0]) + Math.abs(v.tiltT[1] - v.tilt[1]) > 2e-4;
      if (sig !== lastSig || L !== lastL) { lastChange = now; lastSig = sig; lastL = L; }
      if (!busy && now - lastChange > 1500 && now - lastDraw < 250) return;
      lastDraw = now;
    }

    if (flip) {
      flatT = lerp(flip.from, flip.to, MOVE(clamp01((now - flip.start) / MOVE_MS)));
      if (now - flip.start > MOVE_MS + CASCADE_MS) { flatT = flip.to; flip = null; }
    } else flatT = flatWant;
    { // Display sizes glide to a new setting (ease-out, about a fifth of a second)
      const t = opts.tune(), k = 1 - Math.exp(-dt / 0.09);
      dotShown = dotShown == null ? t.dot : Math.abs(t.dot - dotShown) < 0.01 ? t.dot : dotShown + (t.dot - dotShown) * k;
      cornerShown = cornerShown == null ? t.corner : Math.abs(t.corner - cornerShown) < 0.01 ? t.corner : cornerShown + (t.corner - cornerShown) * k;
    }
    // hover enlargement: grows and shrinks with a soft landing, no bounce (critically damped)
    for (const n of new Set([...hoverAmt.keys(), ...(hover && !hover.hub ? [hover] : [])])) {
      const h = hoverAmt.get(n) ?? { x: 0, v: 0 }, want = n === hover ? 1 : 0;
      for (let i = 0; i < 2; i++) { h.v += (900 * (want - h.x) - 2 * 30 * h.v) * (dt / 2); h.x += h.v * (dt / 2); }
      h.x = clamp01(h.x);
      if (!want && Math.abs(h.x) < 0.002 && Math.abs(h.v) < 0.01) hoverAmt.delete(n); else hoverAmt.set(n, h);
    }
    const flat = flatWant === 1;

    // 3D, as Lovelace: after a drag it glides on (×0.92 every 16 ms); left alone 1.6 s it turns slowly
    // by itself, round its upright axis so up stays up; the pointer tilts the view a little.
    const ms = dt * 1000;
    spinning = false;
    if (!flat) {
      if (fly) { // double-click: back to the starting view, on a smooth in-out over 650 ms
        const e = smoother(clamp01((now - fly.start) / 650)), to = mul(rotX(PITCH), rotY(YAW));
        v.M = orthonormal(fly.from.map((x, i) => x + (to[i] - x) * e));
        if (e >= 1) fly = null;
      } else if (!drag) {
        if (Math.abs(v.vel[0]) + Math.abs(v.vel[1]) > 1e-4) {
          const g = Math.pow(GLIDE, ms / 16);
          v.vel[0] *= g; v.vel[1] *= g;
          v.M = mul(mul(rotY(-v.vel[0]), rotX(v.vel[1])), v.M);
        } else if (now - lastTouch > IDLE_MS && !rise && !pinch && !opts.picked() && !document.hidden) {
          v.M = mul(v.M, rotY(SPIN * ms)); spinning = true;
        }
      }
      if ((++frameN % 180) === 0) v.M = orthonormal(v.M);
      const tk = 1 - Math.exp(-ms / TILT_MS), want = drag ? [0, 0] : v.tiltT;
      v.tilt[0] += (want[0] - v.tilt[0]) * tk; v.tilt[1] += (want[1] - v.tilt[1]) * tk;
    } else { v.tilt[0] = v.tilt[1] = 0; }
    // 3D opening up: the camera comes down from above to the side as the references rise
    if (rise && !flat) {
      const u = (now - rise.start) / RISE_MS;
      if (!rise.held) v.M = mul(rotX(lerp(rise.pitchFrom, PITCH, MOVE(clamp01(u)))), rotY(YAW));
      if (u > 1.4) rise = null;
    }
    // the screen offset: centres the stack, or — with a reference open in 3D — brings it to the
    // middle of the space left of the panel, so the panel never hides it
    if (!flat && !drag) {
      let gx = fitO.x, gy = fitO.y;
      const pk = opts.picked();
      if (pk && L.info.has(pk) && cam) {
        const P = project(cur.get(pk) ?? target(pk, now), cam);
        if (panelFor !== w) { panelFor = w; panelW = parseFloat(getComputedStyle(canvas).getPropertyValue("--insp-w")) || Math.min(480, Math.max(320, w * 0.3)); } // read once per width, not every frame
        const panel = panelW;
        gx = v.ox + ((w - panel - 24) / 2 - P.x); gy = v.oy + (cam.cy - P.y);
      }
      const k = 1 - Math.exp(-dt / 0.2);
      v.ox += (gx - v.ox) * k; v.oy += (gy - v.oy) * k;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const c = camera(); cam = c;
    const t = opts.tune(), color = opts.color, picked = opts.picked(), R = L.R;
    const items = [];
    { const ax = { ...AXES_DEFAULT, ...(t.axes || {}) }; if (hFor && hFor.key !== `${ax.x}|${ax.y}|${ax.z}`) fitted = false; } // new axes: frame the cloud again
    heights(t.axes);
    for (const n of L.info.keys()) {
      const T = target(n, now), prev = cur.get(n);
      const p = prev ? lerp3(prev, T, 0.12) : T; // relayouts glide
      cur.set(n, p);
      if (born.has(n) && now - born.get(n) > 800) born.delete(n);
      items.push({ n, a: presence(n, now), P: project(p, c) });
    }
    const byNode = new Map(items.map((it) => [it.n, it]));
    const depth = (z) => 1 - 0.55 * clamp01((z / R + 1) / 2) * (1 - c.f); // nearer: brighter

    // Hover: a reference card first (they sit on top), then a tag circle, then the centre.
    // The card under the mouse is found by its plain size; the one already pointed at keeps its
    // enlarged size, so it can't flicker between growing and shrinking at its edge.
    const was = hover;
    hover = null;
    if (s.mouse && !drag?.moved) {
      let best = Infinity;
      for (const it of items) {
        if (it.a < 0.5 || it.n.hub || it.n === L.centre) continue;
        const half = Math.max(8, (it.n === was ? size(it, t) : size(it, t, true)) / 2 + 2);
        if (Math.abs(it.P.x - s.mouse.x) <= half && Math.abs(it.P.y - s.mouse.y) <= half && it.P.z < best) { best = it.P.z; hover = it.n; }
      }
      if (!hover) for (const it of items) {
        if (it.a < 0.5 || !(it.n.hub || it.n === L.centre)) continue;
        const r = size(it, t) / 2 + 3;
        if (Math.hypot(it.P.x - s.mouse.x, it.P.y - s.mouse.y) <= r && it.P.z < best) { best = it.P.z; hover = it.n; }
      }
    }
    const focus = hover ?? picked;
    const linked = new Set();
    if (focus) { linked.add(focus); for (const p of focus.parents ?? []) linked.add(p); for (const it of items) if (it.n.parents?.includes(focus)) linked.add(it.n); }

    // 3D: the three axes through the middle, as in Lovelace's space, each named at both ends
    hoverLv = null;
    if (c.f < 0.99 && axesNow) {
      const ga = (1 - c.f) * (intro && !intro.handover ? 0 : 1), ext = S3 * 1.18;
      const ends = [[axesNow.x, { x: -ext, y: 0, z: 0 }, { x: ext, y: 0, z: 0 }], [axesNow.y, { x: 0, y: ext, z: 0 }, { x: 0, y: -ext, z: 0 }], [axesNow.z, { x: 0, y: 0, z: -ext }, { x: 0, y: 0, z: ext }]];
      ctx.lineWidth = 1; ctx.font = `400 11px ${color("--font")}`; ctx.textBaseline = "middle";
      for (const [ax, A0, B0] of ends) {
        const A = project({ x: A0.x + v.px, y: A0.y, z: A0.z + v.pz }, c), B = project({ x: B0.x + v.px, y: B0.y, z: B0.z + v.pz }, c);
        const g = ctx.createLinearGradient(A.x, A.y, B.x, B.y);
        g.addColorStop(0, `rgba(255,255,255,${0.04 * ga})`); g.addColorStop(0.5, `rgba(255,255,255,${0.18 * ga})`); g.addColorStop(1, `rgba(255,255,255,${0.04 * ga})`);
        ctx.strokeStyle = g; ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.stroke();
        for (const [P, label] of [[A, ax.ends[0]], [B, ax.ends[1]]]) { // nearer ends read brighter
          ctx.textAlign = P.x < c.cx ? "right" : "left";
          ctx.fillStyle = `rgba(255,255,255,${(0.32 + 0.3 * clamp01(0.5 - P.z / (2 * S3))) * ga})`;
          ctx.fillText(label, P.x + (P.x < c.cx ? -8 : 8), P.y);
        }
      }
      ctx.textBaseline = "alphabetic";
    }

    // Lines: each reference (and the centre) to its tags. Straight after the opening they are
    // already there, at full strength (the opening brought them up), while the tags swell in.
    ctx.lineWidth = 1;
    const grow = intro?.handover ? (now - intro.start) / 1000 : null;
    const linePaths = new Map();
    for (const it of items) {
      for (const par of it.n.parents ?? []) {
        const pt = byNode.get(par);
        if (!pt) continue;
        const hot = focus && (it.n === focus || par === focus);
        if (soloLv && !it.n.hub && it.n !== L.centre && levelOf(hgt.get(it.n) ?? 0) !== soloLv && !hot && c.f < 0.5) continue;
        const a = Math.min(it.a, pt.a) * (hot ? 0.7 : (it.n === L.centre ? 0.12 : 0.07) * depth((it.P.z + pt.P.z) / 2) * (focus ? 0.45 : 1));
        const from = pt.P, to = it.P, k = 1;
        const la = grow != null ? it.a * (hot ? 0.7 : (it.n === L.centre ? 0.12 : 0.07) * depth((it.P.z + pt.P.z) / 2) * (focus ? 0.45 : 1)) : a;
        if (la < 0.005) continue;
        // gathered into one path per colour and strength (a thousand separate strokes a frame stuttered)
        const key = (hot ? "h" : "n") + Math.round(la * 400);
        let p = linePaths.get(key); if (!p) linePaths.set(key, (p = { path: new Path2D(), style: hot ? `rgba(245,245,247,${Math.round(la * 400) / 400})` : `rgba(255,255,255,${Math.round(la * 400) / 400})` }));
        p.path.moveTo(from.x, from.y); p.path.lineTo(from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k);
      }
    }
    for (const { path, style } of linePaths.values()) { ctx.strokeStyle = style; ctx.stroke(path); }

    // References, tags and the centre, far to near.
    items.sort((a, b) => b.P.z - a.P.z);
    const used = new Set();
    for (const hub of L.hubs) { hub.rep = hub.kids?.find((k) => k.img && !used.has(k)) ?? hub.kids?.find((k) => k.img); if (hub.rep) used.add(hub.rep); }
    for (const it of items) {
      if (it.a <= 0.01) continue;
      let dim = focus && !linked.has(it.n) ? 0.35 : 1;
      if (!it.n.hub && it.n !== L.centre && c.f < 1 && levels.length > 1) {
        const up = maxH > 0 ? -(hgt.get(it.n) ?? 0) / maxH : 0;
        dim *= lerp(0.62 + 0.38 * up, 1, c.f);                                     // 3D: higher reads brighter
        if (soloLv && levelOf(hgt.get(it.n) ?? 0) !== soloLv) dim *= lerp(0.18, 1, c.f); // one level alone
      }
      const alpha = it.a * depth(it.P.z) * dim;
      if (it.n.hub && it.n !== L.centre) drawHub(ctx, it, t, alpha, color);
      else drawCard(ctx, it, t, alpha, it.n === picked || it.n === hover, color);
    }
    // Tag names last, so nothing covers them.
    ctx.font = `500 12px ${color("--font-label")}`; ctx.textAlign = "center"; ctx.lineJoin = "round";
    // names never sit on one another: the nearest (or pointed-at) goes first, the next one that would
    // touch it moves up a line, and one that still can't fit waits until the view turns
    const placed = [];
    const named = items.filter((it) => it.n.hub && it.a >= 0.05).sort((a, b) => (b.n === focus) - (a.n === focus) || a.P.z - b.P.z);
    for (const it of named) {
      const dim = focus && !linked.has(it.n) ? 0.35 : 1;
      const wN = ctx.measureText(it.n.id).width + 8, hN = 15;
      let y = it.n === L.centre ? it.P.y + size(it, t) / 2 + 20 : it.P.y - size(it, t) / 2 - 8, ok = false;
      for (let k = 0; k < 4 && !ok; k++, y -= hN) ok = !placed.some((r) => Math.abs(r.x - it.P.x) < (r.w + wN) / 2 && Math.abs(r.y - y) < hN);
      if (!ok) continue;
      y += hN; placed.push({ x: it.P.x, y, w: wN });
      ctx.globalAlpha = it.a * (0.4 + 0.6 * depth(it.P.z)) * dim;
      ctx.lineWidth = 4; ctx.strokeStyle = color("--white"); ctx.strokeText(it.n.id, it.P.x, y);
      ctx.fillStyle = color("--black"); ctx.fillText(it.n.id, it.P.x, y);
    }
    ctx.globalAlpha = 1; ctx.lineWidth = 1;
    // The pointed-at reference's title and tags under it.
    if (hover && !hover.hub && hover.entry) {
      const it = byNode.get(hover), below = it.P.y + size(it, t) / 2;
      ctx.textAlign = "center";
      if (hover.entry.title) { ctx.font = `500 13px ${color("--font")}`; ctx.fillStyle = color("--black"); ctx.fillText(hover.entry.title.slice(0, 60), it.P.x, below + 20); }
      if (hover.entry.tags?.length) { ctx.font = `400 11px ${color("--font")}`; ctx.fillStyle = color("--muted"); ctx.fillText(hover.entry.tags.join(" · "), it.P.x, below + 38); }
    }
    canvas.style.cursor = drag?.moved ? (drag.mode === "move" ? "grabbing" : drag.mode === "pan" ? "move" : "grabbing") : hover ? "pointer" : !flat ? "grab" : "default";
  }

  // On-screen size of an item, px.
  function size(it, t, plain = false) {
    const { n, P } = it;
    if (n === L.centre) return CENTRE * P.k * (1 + 0.6 * (1 - flatT)); // the reference point stands out in 3D
    if (n.hub) return Math.max(18, HUB * 2 * P.k) * (intro?.handover ? 0.55 + 0.45 * (it.a ?? 1) : 1); // swells in after the opening
    const base = CARD * P.k * ((dotShown ?? t.dot) / 15) * lerp(1.5, 1, flatT), h = plain ? 0 : hoverAmt.get(n)?.x ?? 0; // 3D: cards read as pictures, as in Lovelace's space
    return h ? base + (Math.max(base, t.hover) - base) * h : base;
  }

  // Small cards come from a ready-made 64 px sprite (motion.js): clipping and resampling a thousand
  // photos every frame made the map stutter. Big cards, and any whose sprite isn't ready yet, use the photo.
  function drawCard(ctx, it, t, alpha, ring, color) {
    const { n, P } = it, sz = size(it, t), r = sz / 2, cr = Math.min(cornerShown ?? t.corner, sz * 0.15);
    const img = n.img ?? (n === L.centre ? n.kids?.find((k) => k.img)?.img : null); // a project: its first reference
    ctx.globalAlpha = alpha;
    const sp = img && sz * (window.devicePixelRatio || 1) <= SPRITE * 1.15 ? spriteOf(img) : null;
    if (sp) ctx.drawImage(sp, P.x - r, P.y - r, sz, sz);
    else {
      ctx.fillStyle = color("--grey");
      ctx.beginPath(); ctx.roundRect(P.x - r, P.y - r, sz, sz, cr); ctx.fill();
      if (img) { ctx.save(); ctx.beginPath(); ctx.roundRect(P.x - r, P.y - r, sz, sz, cr); ctx.clip(); drawCover(ctx, img, P.x - r, P.y - r, sz); ctx.restore(); }
    }
    if (n === L.centre) { ctx.globalAlpha = alpha * 0.6; ctx.strokeStyle = "rgba(255,255,255,0.3)"; ctx.beginPath(); ctx.roundRect(P.x - r - 5, P.y - r - 5, sz + 10, sz + 10, cr + 5); ctx.stroke(); }
    if (ring) { ctx.globalAlpha = alpha; ctx.strokeStyle = color("--black"); ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(P.x - r - 1, P.y - r - 1, sz + 2, sz + 2, cr + 1); ctx.stroke(); ctx.lineWidth = 1; }
    ctx.globalAlpha = 1;
  }

  function drawHub(ctx, it, t, alpha, color) {
    const { n, P } = it, r = size(it, t) / 2, img = n.rep?.img;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color("--black");
    if (!img) { ctx.beginPath(); ctx.arc(P.x, P.y, Math.max(3, r * 0.3), 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; return; }
    ctx.beginPath(); ctx.arc(P.x, P.y, r + 1.5, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.arc(P.x, P.y, r, 0, Math.PI * 2); ctx.clip(); drawCover(ctx, img, P.x - r, P.y - r, r * 2); ctx.restore();
    if (n === hover) { ctx.strokeStyle = color("--black"); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(P.x, P.y, r + 3, 0, Math.PI * 2); ctx.stroke(); ctx.lineWidth = 1; }
    ctx.globalAlpha = 1;
  }

  // ---------- input (only while the map is shown) ----------
  const local = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const on = () => s.view3d && !s.holdIntro;
  const touched = () => { lastTouch = performance.now(); };
  const click = () => {
    if (!hover && hoverLv && !flatWant) { soloLv = soloLv === hoverLv ? null : hoverLv; return; } // a level alone, or all again
    if (!hover) { soloLv = null; return opts.onEmpty(); }
    if (hover.entry) return opts.onOpen(hover.entry); // a reference (or the AxiA symbol): open it
    if (hover.hub) opts.onHub(hover);                  // a tag, or a project in the centre
  };
  const zoomFlatAt = (m, k) => { // 2D: zoom keeping the point under the cursor where it is
    if (!cam) return;
    const wx = (m.x - cam.cx) / cam.s2 + flatCam.x, wy = (m.y - cam.cy) / cam.s2 + flatCam.y;
    const z = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX * 2, flatCam.zoom * k)), s2 = (cam.s2 / flatCam.zoom) * z;
    flatCam.zoom = z; flatCam.x = wx - (m.x - cam.cx) / s2; flatCam.y = wy - (m.y - cam.cy) / s2;
  };
  // Screen movement (px) at a point of the disc -> movement on the disc (x, z).
  const onDisc = (p) => {
    if (!cam) return () => ({ x: 0, z: 0 });
    const P = project(p, cam), X = project({ x: p.x + 1, y: p.y, z: p.z }, cam), Z = project({ x: p.x, y: p.y, z: p.z + 1 }, cam);
    const a = X.x - P.x, b = X.y - P.y, c = Z.x - P.x, d = Z.y - P.y, det = a * d - b * c;
    return (dx, dy) => (Math.abs(det) < 1e-9 ? { x: 0, z: 0 } : { x: (d * dx - c * dy) / det, z: (-b * dx + a * dy) / det });
  };
  const listeners = {
    contextmenu: (e) => { if (on()) e.preventDefault(); }, // right-drag moves the map
    wheel: (e) => {
      if (!on()) return;
      e.preventDefault(); touched();
      // 2D: scrolling always zooms (mouse wheel, smooth-scrolling mouse or two fingers; drag moves the map).
      // 3D: a trackpad's two fingers slide the map, a pinch zooms; a mouse wheel zooms.
      const pinchZoom = e.ctrlKey, wheel = !e.ctrlKey && e.deltaX === 0 && (e.deltaMode === 1 || (Math.abs(e.deltaY) >= 40 && Number.isInteger(e.deltaY)));
      if (!pinchZoom && !wheel && !flatWant) {
        opts.onGesture?.("pan");
        if (flatWant && cam) { flatCam.x += e.deltaX / cam.s2; flatCam.y += e.deltaY / cam.s2; }
        else { const d = onDisc({ x: v.px, y: 0, z: v.pz })(-e.deltaX, -e.deltaY); v.px -= d.x; v.pz -= d.z; }
        return;
      }
      opts.onGesture?.("zoom");
      const k = Math.exp(-Math.max(-60, Math.min(60, e.deltaY * (pinchZoom ? 4 : 1))) * 0.0012);
      if (flatWant) zoomFlatAt(local(e), k);
      else v.zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, v.zoom * k));
    },
    dblclick: (e) => { if (!on()) return; e.preventDefault(); reset(); },
    pointerdown: (e) => {
      if (!on()) return;
      const m = local(e); touched();
      canvas.setPointerCapture(e.pointerId);
      if (e.button === 1) e.preventDefault(); // no autoscroll on middle click
      if (e.pointerType === "touch") {
        fingers.set(e.pointerId, m);
        if (fingers.size === 2) { const [a, b] = [...fingers.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), zoom: flatWant ? flatCam.zoom : v.zoom }; drag = null; return; }
        drag = { ...m, last: m, moved: false, mode: flatWant ? "pan" : "turn" };
        return;
      }
      s.mouse = m; frame(); // what is under the pointer right now
      // left on an image or tag: move it; left on empty space or right: move the map; middle or Shift: turn
      const grab = e.button === 0 && !e.shiftKey && hover && hover !== L?.centre && flatWant ? hover : null; // 3D: places come from the axes, so a drag turns
      const mode = grab ? "move" : flatWant ? "pan" : e.button === 0 && !e.shiftKey ? "turn" : "pan"; // 3D: drag turns; Shift / right / middle moves
      drag = { ...m, last: m, moved: false, mode, node: grab, button: e.button };
      v.vyaw = v.vpitch = 0; v.vel = [0, 0];
    },
    pointermove: (e) => {
      if (!on()) return;
      const m = local(e);
      if (e.pointerType === "touch") {
        if (!fingers.has(e.pointerId)) return;
        fingers.set(e.pointerId, m);
        if (pinch && fingers.size === 2) {
          const [a, b] = [...fingers.values()], z = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, (pinch.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.d));
          if (flatWant) flatCam.zoom = z; else v.zoom = z;
          touched(); return;
        }
      } else {
        s.mouse = m; touched(); // any movement counts: it only turns by itself when left alone
        if (!flatWant && cam) { v.tiltT[0] = TILT * Math.max(-1, Math.min(1, (m.x / cam.w) * 2 - 1)); v.tiltT[1] = TILT * Math.max(-1, Math.min(1, (m.y / cam.h) * 2 - 1)); }
      }
      if (!drag) return;
      if (Math.hypot(m.x - drag.x, m.y - drag.y) > (e.pointerType === "touch" ? 6 : 3)) drag.moved = true;
      if (!drag.moved) return;
      const dx = m.x - drag.last.x, dy = m.y - drag.last.y;
      drag.last = m;
      if (drag.mode === "move" && drag.node && L?.info.has(drag.node)) { // the image follows the mouse on the disc
        const I = L.info.get(drag.node), d = onDisc(cur.get(drag.node) ?? I.T)(dx, dy);
        I.T = { x: I.T.x + d.x, y: I.T.y, z: I.T.z + d.z };
        cur.set(drag.node, I.T);
        moved.set(drag.node, { x: I.T.x, z: I.T.z });
        const o = L.sim.sh.get(drag.node); // held in the simulation where the mouse has it
        if (o) { o.x = I.T.x; o.y = I.T.z; L.sim.state.dragged = o; L.sim.state.heat = Math.max(L.sim.state.heat, 0.3); }
      } else if (drag.mode === "pan") {
        if (flatWant && cam) { flatCam.x -= dx / cam.s2; flatCam.y -= dy / cam.s2; }
        else { const d = onDisc({ x: v.px, y: 0, z: v.pz })(dx, dy); v.px -= d.x; v.pz -= d.z; }
      } else { v.vel = [TURN_PX * dx, TURN_PX * dy]; v.M = mul(mul(rotY(-v.vel[0]), rotX(v.vel[1])), v.M); fly = null; if (rise) rise.held = true; } // turn any way, as Lovelace (0.008 rad a pixel)
      touched();
    },
    pointerup: (e) => {
      if (!on()) return;
      if (e.pointerType === "touch") {
        fingers.delete(e.pointerId);
        if (pinch) { if (!fingers.size) pinch = null; drag = null; return; }
        if (drag && !drag.moved) { s.mouse = local(e); frame(); click(); s.mouse = null; }
      } else if (drag && !drag.moved && drag.button === 0) click();
      if (drag?.moved) opts.onGesture?.(drag.mode); // "move" | "pan" | "turn" (for the tour)
      if (drag?.node && L?.sim.state.dragged) { L.sim.state.dragged.pinned = true; L.sim.state.dragged = null; } // dropped: it stays where it was put
      drag = null; touched();
    },
    pointerleave: (e) => { if (!on() || e.pointerType === "touch") return; s.mouse = null; v.tiltT = [0, 0]; },
    pointercancel: (e) => { if (!on()) return; fingers.delete(e.pointerId); pinch = null; drag = null; if (L) L.sim.state.dragged = null; },
  };
  for (const [type, fn] of Object.entries(listeners)) canvas.addEventListener(type, fn, type === "wheel" ? { passive: false } : undefined);
  const detach = () => { for (const [type, fn] of Object.entries(listeners)) canvas.removeEventListener(type, fn); };

  return {
    frame,
    reset,
    detach,
    unpin() { moved.clear(); lastNodes = null; }, // put everything the user moved back in the layout
    // 2D (true) or 3D (false). While shown, the space glides between them; when first shown, it starts there.
    setFlat(f) {
      const to = f ? 1 : 0;
      if (to === flatWant && !flip) return;
      flatWant = to;
      if (!wasOn) { flatT = to; flip = null; return; }
      flip = { from: flatT, to, start: performance.now() };
      if (!to) { // into 3D: the best view of the whole stack, arrived at by coming down from above as everything rises
        Object.assign(v, { yaw: YAW, pitch: PITCH, vyaw: 0, vpitch: 0, px: 0, pz: 0, vel: [0, 0] }); fly = null; fit3d();
        rise = { start: performance.now() + MOVE_MS * 0.4, pitchFrom: PITCH_TOP };
        v.M = mul(rotX(PITCH_TOP), rotY(YAW)); soloLv = null; lastTouch = performance.now();
      }
    },
    sleep() { wasOn = false; intro = null; hover = null; drag = null; },
    // Where everything will be when the map shows (screen px on this canvas), for the opening to land
    // its cards on: [{ n, kind: "ref" | "hub" | "centre", x, y, size, corner, alpha }].
    targets() {
      if (!L) return null;
      if (!fitted) { fit3d(); fitted = true; }
      const saved = intro; intro = null; const c = camera(); intro = saved;
      const t = opts.tune(), R = L.R, depth = (z) => 1 - 0.55 * clamp01((z / R + 1) / 2) * (1 - c.f);
      heights(t.axes);
      return [...L.info].map(([n]) => {
        const P = project(target(n), c), sz = size({ n, P }, t);
        return { n, kind: n === L.centre ? "centre" : n.hub ? "hub" : "ref", x: P.x, y: P.y, size: sz, corner: Math.min(t.corner, sz * 0.15), alpha: depth(P.z) };
      });
    },
    // The opening has landed its cards where the map draws them: show the map at once, as it is,
    // with only the tags, their names and the lines fading in; and no turning for a few seconds.
    handover() { wasOn = true; wantPlay = false; intro = { start: performance.now(), handover: true }; lastTouch = performance.now(); }, // hidden (grid) or held: fades in again when shown
  };
}

// Is a point inside a polygon (screen px)?
function inside(pts, m) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > m.y) !== (b.y > m.y) && m.x < ((b.x - a.x) * (m.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}

// An image cropped to a square, centred.
function drawCover(ctx, img, x, y, size) {
  const { w, h } = sizeOf(img), side = Math.min(w, h);
  ctx.drawImage(img, (w - side) / 2, (h - side) / 2, side, side, x, y, size, size);
}
