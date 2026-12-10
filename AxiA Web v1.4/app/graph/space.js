// The map as a space: the same nodes as before (s.nodes from Graph's rebuild), drawn on a 2D canvas
// with a small projection of our own (no 3D library). Two views of one space:
//   3D  the map's disc seen at an angle, in perspective
//   2D  the same disc seen from straight above
// Mouse (both views): drag an image (or a tag) to move it; drag empty space, or right-drag, to move the
// map; middle-drag (or Shift+drag) to turn it in 3D; wheel to zoom; double-click to reset the view.
// It holds still under the mouse, and turns slowly by itself only when left alone.
// Switching between them glides (the space flattens or opens up), it doesn't cut.
//
// What it shows (AxiA's own map, laid out as the 2D map always was): the lens (AxiA symbol or project)
// in the centre, its tags evenly round it in a ring, and the references spread evenly round the tags
// they have by the same force layout (lib/graph/layout.js), so the whole map is a round, even disc.
// Faint lines link each reference to its tags and light up when you point at it.
// When it opens it simply fades in. The opening film (app/Opening.js) plays before it and holds it
// (s.holdIntro) until the film hands over.
import { sizeOf } from "@/lib/graph/thumbs";
import { step } from "@/lib/graph/layout";

const HUB_R = 300;      // world units: how far the tags sit from the centre
const CAM_D = 1250;     // world units: camera distance in 3D
const CARD = 30;        // world units: a reference's side
const HUB = 15;         // world units: a tag circle's radius
const CENTRE = 34;      // world units: the centre image's side
const PITCH = -0.78, PITCH_MIN = -1.5, PITCH_MAX = -0.12; // looking down at the disc; never from below
const ZOOM_MIN = 0.55, ZOOM_MAX = 3;
const SPIN = 0.035;     // rad/s in 3D when left alone (and the mouse is elsewhere)
const IDLE_MS = 4000;
const FADE_S = 1.0;     // the map fading in when it opens

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeOut = (v) => 1 - (1 - v) ** 3;
const easeInOut = (v) => (v < 0.5 ? 4 * v * v * v : 1 - (-2 * v + 2) ** 3 / 2);
const lerp = (a, b, t) => a + (b - a) * t;
const lerp3 = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t) });
const len3 = (v) => Math.hypot(v.x, v.y, v.z);
const ORIGIN = { x: 0, y: 0, z: 0 };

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
  for (let k = 0; k < 420 && step(state, { spread: 400, hubGap: () => 150 }); k++);
  const info = new Map();
  let R = ring;
  for (const [n, o] of sh) {
    const lift = n.hub || n === centre ? 0 : (rng(n.id + "y")() - 0.5) * 70; // a little depth in 3D
    const T = { x: o.x, y: lift, z: o.y };
    R = Math.max(R, Math.hypot(T.x, T.z));
    info.set(n, { T });
  }
  return { info, centre, hubs, refs, R };
}

// canvas: the map's canvas. s: the map state (nodes, mouse...). opts: { color(cssVar), tune(), picked(),
// covered() -> {top, bottom}, onOpen(entry), onHub(hub), onEmpty() }.
export function createSpace(canvas, s, opts) {
  const v = { yaw: 0.4, pitch: PITCH, zoom: 1, vyaw: 0, vpitch: 0, lx: 0, ly: 0, px: 0, pz: 0 }; // px/pz: 3D pan
  const flatCam = { zoom: 1, x: 0, y: 0 }; // 2D: zoom, and the world point in the middle
  let flatT = 0, flatWant = 0;             // 0 = 3D, 1 = 2D, eased between
  let L = null, lastNodes = null, lastHubs = "", wasOn = false, wantPlay = false;
  let intro = null;                        // the fade-in playing: { start }
  let born = new Map();                    // node -> time it joined later (fades in by itself)
  const cur = new Map();                   // node -> current position (eases toward its target)
  const moved = new Map();                 // node -> where the user dragged it ({x, z})
  let lastTouch = 0, prevT = performance.now(), hover = null, drag = null, pinch = null, cam = null;
  const fingers = new Map();

  function play() { intro = { start: performance.now() }; born = new Map(); wantPlay = false; v.vyaw = v.vpitch = 0; }
  function reset() {
    Object.assign(v, { yaw: 0.4, pitch: PITCH, zoom: 1, vyaw: 0, vpitch: 0, px: 0, pz: 0 });
    Object.assign(flatCam, { zoom: 1, x: 0, y: 0 });
    lastTouch = 0;
  }
  const clampPitch = (p) => Math.max(PITCH_MIN, Math.min(PITCH_MAX, p));

  // How present a node is (0..1): fading in when the map opens, or when it joins later.
  // After the opening: lines run out of the centre to the tags; each tag swells in as its line
  // arrives; then its lines run on out to its references. (s after the hand-over)
  const hubAt = (n) => 0.35 + 0.07 * Math.max(0, L?.hubs.indexOf(n) ?? 0);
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
    const yaw = v.yaw + v.lx, pitch = clampPitch(v.pitch + v.ly);
    return {
      w, h, cx: w / 2, cy: cov.top + free / 2, f: easeInOut(flatT),
      s3: (base * zoom * (CAM_D + R)) / CAM_D, s2: base * flatCam.zoom,
      cy0: Math.cos(yaw), sy0: Math.sin(yaw), cp: Math.cos(pitch), sp: Math.sin(pitch),
    };
  }
  function project(p, c) {
    const px = p.x - v.px, pz = p.z - v.pz;
    const x1 = px * c.cy0 + pz * c.sy0, z1 = -px * c.sy0 + pz * c.cy0;
    const y2 = p.y * c.cp - z1 * c.sp, z2 = p.y * c.sp + z1 * c.cp;
    const k3 = (CAM_D / Math.max(80, CAM_D + z2)) * c.s3;
    if (c.f <= 0) return { x: c.cx + x1 * k3, y: c.cy + y2 * k3, k: k3, z: z2 };
    const fx = c.cx + (p.x - flatCam.x) * c.s2, fy = c.cy + (p.z - flatCam.y) * c.s2; // 2D: the disc from above
    return { x: lerp(c.cx + x1 * k3, fx, c.f), y: lerp(c.cy + y2 * k3, fy, c.f), k: lerp(k3, c.s2, c.f), z: z2 * (1 - c.f) };
  }

  // ---------- frame ----------
  function frame() {
    const now = performance.now(), dt = Math.min(0.05, (now - prevT) / 1000);
    prevT = now;
    const ctx = canvas.getContext("2d"), dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = w * dpr; canvas.height = h * dpr; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // The shown nodes changed: lay out again. A new lens or new tags fades the map in again; single
    // new references fade in by themselves.
    if (s.nodes !== lastNodes) {
      const before = L ? new Set(L.info.keys()) : null;
      for (const n of [...moved.keys()]) if (!s.nodes.includes(n)) moved.delete(n);
      L = layout(s.nodes, s.centre, moved);
      lastNodes = s.nodes;
      const hubsKey = L.hubs.map((n) => n.id).join("|") + "#" + (L.centre?.id ?? "");
      if (!wasOn || hubsKey !== lastHubs || !before) wantPlay = true;
      else for (const n of L.info.keys()) if (!before.has(n)) born.set(n, now);
      lastHubs = hubsKey;
    }
    if (!L || s.holdIntro) return; // the opening film is on top: laid out, waiting
    if (!wasOn) { wasOn = true; wantPlay = true; }
    if (wantPlay && (L.hubs.length || L.refs.length)) play();
    if (intro && now - intro.start > (intro.handover ? 2600 : FADE_S * 1600)) intro = null;

    flatT += (flatWant - flatT) * 0.09;
    if (Math.abs(flatWant - flatT) < 0.002) flatT = flatWant;
    const flat = flatWant === 1;

    // 3D: a little glide after a drag; a slow turn only when left alone with the mouse off the map,
    // so whatever you point at stays where it is.
    if (!drag && !flat) {
      v.yaw += v.vyaw; v.pitch = clampPitch(v.pitch + v.vpitch);
      v.vyaw *= 0.85; v.vpitch *= 0.8;
      if (!intro && !s.mouse && now - lastTouch > IDLE_MS) v.yaw += SPIN * dt;
    }

    const c = camera(); cam = c;
    const t = opts.tune(), color = opts.color, picked = opts.picked(), R = L.R;
    const items = [];
    for (const n of L.info.keys()) {
      const T = L.info.get(n).T, prev = cur.get(n);
      const p = prev ? lerp3(prev, T, 0.12) : T; // relayouts glide
      cur.set(n, p);
      if (born.has(n) && now - born.get(n) > 800) born.delete(n);
      items.push({ n, a: presence(n, now), P: project(p, c) });
    }
    const byNode = new Map(items.map((it) => [it.n, it]));
    const depth = (z) => 1 - 0.55 * clamp01((z / R + 1) / 2) * (1 - c.f); // nearer: brighter

    // Hover: a reference card first (they sit on top), then a tag circle, then the centre.
    hover = null;
    if (s.mouse && !drag?.moved) {
      let best = Infinity;
      for (const it of items) {
        if (it.a < 0.5 || it.n.hub || it.n === L.centre) continue;
        const half = Math.max(8, size(it, t) / 2 + 2);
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

    // Lines: each reference (and the centre) to its tags. Straight after the opening they draw
    // themselves in, out of each tag towards its cards, one after another, over about a second and a half.
    ctx.lineWidth = 1;
    const grow = intro?.handover ? (now - intro.start) / 1000 : null;
    for (const it of items) {
      for (const par of it.n.parents ?? []) {
        const pt = byNode.get(par);
        if (!pt) continue;
        const hot = focus && (it.n === focus || par === focus);
        const a = Math.min(it.a, pt.a) * (hot ? 0.7 : (it.n === L.centre ? 0.12 : 0.07) * depth((it.P.z + pt.P.z) / 2) * (focus ? 0.45 : 1));
        let k = 1, from = pt.P, to = it.P;
        if (grow != null) {
          if (it.n === L.centre) { from = it.P; to = pt.P; k = easeInOut(clamp01((grow - (hubAt(par) - 0.35)) / 0.4)); } // centre → tag, landing as the tag appears
          else k = easeOut(clamp01((grow - hubAt(par) - 0.2 - 0.45 * rng(it.n.id + "~" + (par.id ?? ""))()) / 0.55)); // tag → reference, a little after
        }
        const la = (grow != null ? Math.max(a, (hot ? 0.7 : (it.n === L.centre ? 0.12 : 0.07)) * k) : a) * Math.min(1, k * 1.5);
        if (la < 0.005) continue;
        ctx.strokeStyle = hot ? `rgba(245,245,247,${la})` : `rgba(255,255,255,${la})`;
        ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k); ctx.stroke();
      }
    }

    // References, tags and the centre, far to near.
    items.sort((a, b) => b.P.z - a.P.z);
    const used = new Set();
    for (const hub of L.hubs) { hub.rep = hub.kids?.find((k) => k.img && !used.has(k)) ?? hub.kids?.find((k) => k.img); if (hub.rep) used.add(hub.rep); }
    for (const it of items) {
      if (it.a <= 0.01) continue;
      const dim = focus && !linked.has(it.n) ? 0.35 : 1, alpha = it.a * depth(it.P.z) * dim;
      if (it.n.hub && it.n !== L.centre) drawHub(ctx, it, t, alpha, color);
      else drawCard(ctx, it, t, alpha, it.n === picked || it.n === hover, color);
    }
    // Tag names last, so nothing covers them.
    ctx.font = `500 12px ${color("--font-label")}`; ctx.textAlign = "center"; ctx.lineJoin = "round";
    for (const it of items) {
      if (!it.n.hub || it.a < 0.05) continue;
      const dim = focus && !linked.has(it.n) ? 0.35 : 1;
      ctx.globalAlpha = it.a * (0.4 + 0.6 * depth(it.P.z)) * dim;
      const y = it.n === L.centre ? it.P.y + size(it, t) / 2 + 20 : it.P.y - size(it, t) / 2 - 8;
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
    canvas.style.cursor = drag?.moved ? (drag.mode === "move" ? "grabbing" : drag.mode === "pan" ? "move" : "grabbing") : hover ? "pointer" : "default";
  }

  // On-screen size of an item, px.
  function size(it, t) {
    const { n, P } = it;
    if (n === L.centre) return CENTRE * P.k;
    if (n.hub) return Math.max(18, HUB * 2 * P.k) * (intro?.handover ? 0.55 + 0.45 * (it.a ?? 1) : 1); // swells in after the opening
    const base = CARD * P.k * (t.dot / 15);
    return n === hover ? Math.max(base, t.hover) : base;
  }

  function drawCard(ctx, it, t, alpha, ring, color) {
    const { n, P } = it, sz = size(it, t), r = sz / 2, cr = Math.min(t.corner, sz * 0.15);
    const img = n.img ?? (n === L.centre ? n.kids?.find((k) => k.img)?.img : null); // a project: its first reference
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color("--grey");
    ctx.beginPath(); ctx.roundRect(P.x - r, P.y - r, sz, sz, cr); ctx.fill();
    if (img) { ctx.save(); ctx.beginPath(); ctx.roundRect(P.x - r, P.y - r, sz, sz, cr); ctx.clip(); drawCover(ctx, img, P.x - r, P.y - r, sz); ctx.restore(); }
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
    if (!hover) return opts.onEmpty();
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
      e.preventDefault(); touched(); opts.onGesture?.("zoom");
      const k = Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * 0.0012);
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
      const grab = e.button === 0 && !e.shiftKey && hover && hover !== L?.centre ? hover : null;
      const mode = e.button === 1 || (e.button === 0 && e.shiftKey) ? (flatWant ? "pan" : "turn") : grab ? "move" : "pan";
      drag = { ...m, last: m, moved: false, mode, node: grab, button: e.button };
      v.vyaw = v.vpitch = 0;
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
      } else { s.mouse = m; }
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
      } else if (drag.mode === "pan") {
        if (flatWant && cam) { flatCam.x -= dx / cam.s2; flatCam.y -= dy / cam.s2; }
        else { const d = onDisc({ x: v.px, y: 0, z: v.pz })(dx, dy); v.px -= d.x; v.pz -= d.z; }
      } else { v.vyaw = dx * 0.0035; v.vpitch = dy * 0.0025; v.yaw += v.vyaw; v.pitch = clampPitch(v.pitch + v.vpitch); } // turn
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
      drag = null; touched();
    },
    pointerleave: (e) => { if (!on() || e.pointerType === "touch") return; s.mouse = null; },
    pointercancel: (e) => { if (!on()) return; fingers.delete(e.pointerId); pinch = null; drag = null; },
  };
  for (const [type, fn] of Object.entries(listeners)) canvas.addEventListener(type, fn, type === "wheel" ? { passive: false } : undefined);
  const detach = () => { for (const [type, fn] of Object.entries(listeners)) canvas.removeEventListener(type, fn); };

  return {
    frame,
    reset,
    detach,
    unpin() { moved.clear(); lastNodes = null; }, // put everything the user moved back in the layout
    // 2D (true) or 3D (false). While shown, the space glides between them; when first shown, it starts there.
    setFlat(f) { flatWant = f ? 1 : 0; if (!wasOn) flatT = flatWant; },
    sleep() { wasOn = false; intro = null; hover = null; drag = null; },
    // Where everything will be when the map shows (screen px on this canvas), for the opening to land
    // its cards on: [{ n, kind: "ref" | "hub" | "centre", x, y, size, corner, alpha }].
    targets() {
      if (!L) return null;
      const saved = intro; intro = null; const c = camera(); intro = saved;
      const t = opts.tune(), R = L.R, depth = (z) => 1 - 0.55 * clamp01((z / R + 1) / 2) * (1 - c.f);
      return [...L.info].map(([n, I]) => {
        const P = project(I.T, c), sz = size({ n, P }, t);
        return { n, kind: n === L.centre ? "centre" : n.hub ? "hub" : "ref", x: P.x, y: P.y, size: sz, corner: Math.min(t.corner, sz * 0.15), alpha: depth(P.z) };
      });
    },
    // The opening has landed its cards where the map draws them: show the map at once, as it is,
    // with only the tags, their names and the lines fading in; and no turning for a few seconds.
    handover() { wasOn = true; wantPlay = false; intro = { start: performance.now(), handover: true }; lastTouch = performance.now(); }, // hidden (grid) or held: fades in again when shown
  };
}

// An image cropped to a square, centred.
function drawCover(ctx, img, x, y, size) {
  const { w, h } = sizeOf(img), side = Math.min(w, h);
  ctx.drawImage(img, (w - side) / 2, (h - side) / 2, side, side, x, y, size, size);
}
