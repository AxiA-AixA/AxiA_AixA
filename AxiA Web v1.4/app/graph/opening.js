// The opening before the map, in AxiA's colours (black, translucent greys), copying two
// ManvsMachine films for Legora. Timings and speeds are measured from the films frame by frame:
//
// A. Glass plates (the glass slide of "File Under…"), 0 – 5.95 s
//    0.0   every plate stands edge-on, a sliver; all of them turn to face you together, fast at first
//          and slowing for seconds: turned 90°·e^(−t/1.1) (68° at 0.3 s, 52° at 0.6, 30° at 1.2, 10° at 2.4)
//    0.0   the field drifts left, braking the same way: 0.25 screen widths in all, e^(−t/1.0)
//    3.9   the camera starts to rise (32° up, turned 34°, by 5.95) while the plates sort by tone
//          into six rows, each row a stack of plates one behind another like cards, done at 5.9
// B. Into the box, 5.8 – 6.45 s: a small window appears in the middle and the rows fly into it,
//    row after row, picking up speed; the references show inside it on rings.
// C. The files (the opening of "Law & Order", 1.26 – 2.2 s of it), from 6.5 s: the window grows to
//    85% of the width in 0.34 s, nearly evenly; its frame drops away and the references burst out
//    (half a screen width a second) and brake hard within 0.3 s onto a tilted floor, which then drifts
//    in slowly; then the floor bows down into the dark, the map fades in (onLand) and the film ends (onEnd).
// Drawn on a 2D canvas with its own camera (perspective; flat things drawn through the affine of three
// projected corners). freezeAt / drawAt draw a given moment, for checking frames.

const GLASS_END = 5.95;
const INTO0 = 5.8, INTO1 = 6.45;            // B: the plates fly into the box
const WIN0 = 6.5, WIN1 = 6.84;              // C: the window grows
const BURST = WIN1 + 0.02;                  // its frame drops, the references burst out
const BOW0 = BURST + 1.9, BOW1 = BOW0 + 1.2; // the floor bows down
export const OPENING_S = BOW1 + 0.15;
const LAND_AT = BOW0 + 0.25;
const SKIP_TO = BOW0 - 0.1;

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeOutExpo = (v) => (v >= 1 ? 1 : 1 - 2 ** (-10 * v));
const easeOut = (v) => 1 - (1 - v) ** 3;
const easeOutSine = (v) => Math.sin((v * Math.PI) / 2);
const easeInOut = (v) => (v < 0.5 ? 4 * v * v * v : 1 - (-2 * v + 2) ** 3 / 2);
const easeIn = (v) => v * v * v;
const lerp = (a, b, t) => a + (b - a) * t;
const seg = (t, a, b) => clamp01((t - a) / (b - a));
const rad = (d) => (d * Math.PI) / 180;
const rnd = (i, j) => { const x = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453; return x - Math.floor(x); };

// items: [{ img (filled in when loaded), title }]. opts: { font, onLand, onEnd, freezeAt }.
export function createOpening(canvas, items, opts = {}) {
  const ctx = canvas.getContext("2d");
  const font = opts.font || "Helvetica Neue, Helvetica, Arial, sans-serif";
  let dpr = 1;
  let view = { s: 1, tx: 0, ty: 0 }; // an extra 2D scale/shift applied after projection

  // ---------- a camera: elevation (deg), yaw, distance, look-at point ----------
  const focal = (W, H) => Math.max(W, H * 1.5) * 0.92;
  function makeCam(e, yaw, D, look, W, H, lens = 1) {
    const el = rad(Math.min(89.5, e));
    const pos = { x: look.x + Math.sin(yaw) * Math.cos(el) * D, y: look.y + Math.sin(el) * D, z: look.z + Math.cos(yaw) * Math.cos(el) * D };
    const f = norm({ x: look.x - pos.x, y: look.y - pos.y, z: look.z - pos.z });
    const r = norm(cross(f, { x: 0, y: 1, z: 0 })), u = cross(r, f);
    const F = focal(W, H) * lens;
    return (p) => {
      const d = { x: p.x - pos.x, y: p.y - pos.y, z: p.z - pos.z };
      const z = Math.max(20, dot(d, f)), k = F / z;
      return { x: (W / 2 + dot(d, r) * k) * view.s + view.tx, y: (H / 2 - dot(d, u) * k) * view.s + view.ty, z, k: k * view.s };
    };
  }
  // the 2D transform that draws a 100 × (100·hr) local box onto three projected corners
  function through(TL, TR, BL, hr = 1) {
    const ax = (TR.x - TL.x) / 100, ay = (TR.y - TL.y) / 100, bx = (BL.x - TL.x) / (100 * hr), by = (BL.y - TL.y) / (100 * hr);
    if (Math.abs(ax * by - ay * bx) < 0.0004) return false;
    ctx.setTransform(dpr * ax, dpr * ay, dpr * bx, dpr * by, dpr * TL.x, dpr * TL.y);
    return true;
  }

  // =================== A. glass plates ===================
  const PW = 165, PH = 190, HR = PH / PW, ROWS = 6, PER_ROW = 24, NP = ROWS * PER_ROW;
  const ROW_GAP = PW * 1.18, STACK = PW * 0.2;   // the block: rows side by side, plates one behind another
  const DRIFT = 0.25, DRIFT_TAU = 1.0, TURN_TAU = 1.1;
  const plates = Array.from({ length: NP }, (_, i) => ({
    x: lerp(-1150, 1550, rnd(i, 1)), y: (rnd(i, 2) + rnd(i, 9) - 1) * 560 /* denser across the middle */, z: lerp(-800, 420, rnd(i, 3)),
    jit: (rnd(i, 5) - 0.5) * 0.24, tilt: (rnd(i, 6) - 0.5) * 0.12, row: i % ROWS,
  }));
  const byRow = Array.from({ length: ROWS }, () => []);
  for (const p of plates) byRow[p.row].push(p);
  byRow.forEach((row, k) => row.sort((a, b) => b.z - a.z).forEach((p, j) => {
    p.tone = k / (ROWS - 1);
    p.block = { x: (k - (ROWS - 1) / 2) * ROW_GAP, y: 0, z: ((row.length - 1) / 2 - j) * STACK };
    p.sortAt = 3.9 + rnd(j, k + 11) * 0.4;      // they leave the field over half a second…
    p.flyAt = INTO0 + k * 0.05 + j * 0.012;       // …and fly into the box row by row, front plate first
  }));
  function plateAt(p, t, W) {
    const drift = DRIFT * W * 0.92 * (1 - Math.exp(-t / DRIFT_TAU)); // in world units at the field's depth
    const free = { x: p.x - drift, y: p.y, z: p.z };
    const q = easeInOut(seg(t, p.sortAt, p.sortAt + 1.6));
    const turn = (Math.PI / 2) * Math.exp(-t / TURN_TAU) * (1 + p.jit);
    return { c: q > 0 ? lerp3(free, p.block, q) : free, theta: (turn + p.tilt) * (1 - q), q };
  }
  function glassCam(t, W, H) {
    const q = easeInOut(seg(t, 3.9, 5.95));
    // a long lens, as in the film: little perspective, so the plates turn together across the screen
    return makeCam(lerp(0, 32, q), lerp(0, -0.6, q), lerp(3000, 2700, q), { x: 0, y: lerp(0, -40, q), z: 0 }, W, H, 2);
  }
  function drawPlate(proj, p, c, theta, alpha) {
    const hw = PW / 2, hh = PH / 2, ux = Math.cos(theta), uz = Math.sin(theta);
    const TL = proj({ x: c.x - ux * hw, y: c.y + hh, z: c.z + uz * hw });
    const TR = proj({ x: c.x + ux * hw, y: c.y + hh, z: c.z - uz * hw });
    const BL = proj({ x: c.x - ux * hw, y: c.y - hh, z: c.z + uz * hw });
    ctx.save();
    const tone = p.tone ?? 0.5;
    if (Math.abs(ux) < 0.05) { // edge-on: a sliver of light (the plate's thickness)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalAlpha = alpha * 0.85; ctx.strokeStyle = "rgba(235,236,240,0.9)"; ctx.lineWidth = Math.max(1.2, 3 * TL.k * 0.6);
      const mx = (TR.x - TL.x) / 2, my = (TR.y - TL.y) / 2;
      ctx.beginPath(); ctx.moveTo(TL.x + mx, TL.y + my); ctx.lineTo(BL.x + mx, BL.y + my); ctx.stroke();
      ctx.restore(); return;
    }
    // the thickness: the same outline a little behind, seen as a darker edge as the plate turns
    const back = (o) => proj({ x: o.x + uz * 6, y: o.y, z: o.z + ux * -6 });
    if (through(back({ x: c.x - ux * hw, y: c.y + hh, z: c.z + uz * hw }), back({ x: c.x + ux * hw, y: c.y + hh, z: c.z - uz * hw }), back({ x: c.x - ux * hw, y: c.y - hh, z: c.z + uz * hw }), HR)) {
      ctx.globalAlpha = alpha; ctx.strokeStyle = `rgba(255,255,255,${0.2 + 0.15 * tone})`; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.roundRect(0, 0, 100, 100 * HR, 20); ctx.stroke();
    }
    if (!through(TL, TR, BL, HR)) { ctx.restore(); return; }
    const g = Math.round(lerp(40, 230, tone)); // each row its own grey, as each row is its own colour in the film
    ctx.globalAlpha = alpha;
    ctx.fillStyle = `rgba(${g},${g},${g + 4},${0.06 + 0.2 * tone})`;
    ctx.beginPath(); ctx.roundRect(0, 0, 100, 100 * HR, 20); ctx.fill();
    const sheen = ctx.createLinearGradient(0, 0, 100, 100 * HR);
    sheen.addColorStop(0, "rgba(255,255,255,0.14)"); sheen.addColorStop(0.55, "rgba(255,255,255,0.015)"); sheen.addColorStop(1, "rgba(255,255,255,0.07)");
    ctx.fillStyle = sheen; ctx.fill();
    ctx.strokeStyle = `rgba(255,255,255,${0.4 + 0.35 * tone})`; ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.roundRect(0.6, 0.6, 98.8, 100 * HR - 1.2, 20); ctx.stroke();
    ctx.restore();
  }

// =================== C. the files ===================
  const N = items.length, S = 64;
  const pitch = S * 2.0, cells = [], side = Math.ceil(Math.sqrt(N)) + 5;
  for (let r = -side; r <= side; r++) for (let c = -side; c <= side; c++) {
    const x = c * pitch + (r % 2 ? pitch / 2 : 0), z = r * pitch * 1.05;
    cells.push({ x, z, d: Math.hypot(x, z * 1.15) });
  }
  cells.sort((a, b) => a.d - b.d);
  const SWIRL = 1.15, gap = S * 1.18, files = [];
  { // evenly on rings inside the window, each near the angle it ends at; the whole turns as one
    let i = 0, ring = 0;
    while (i < N) {
      const r0 = ring === 0 ? 0 : ring * gap, per = ring === 0 ? 1 : Math.max(6, Math.round((2 * Math.PI * r0) / gap));
      const group = [];
      for (let k = 0; k < per && i < N; k++, i++) { const cell = cells[i]; group.push({ it: items[i], cell, a1: Math.atan2(cell.z, cell.x) }); }
      group.sort((a, b) => a.a1 - b.a1);
      const off = group[0]?.a1 ?? 0;
      group.forEach((gr, k) => files.push({ it: gr.it, r0, a0: off + (k / group.length) * Math.PI * 2 - SWIRL * (0.85 + (0.3 * ring) / 12), r1: Math.hypot(gr.cell.x, gr.cell.z), a1: gr.a1, ring }));
      ring++;
    }
    for (const p of files) {
      while (p.a1 - p.a0 > Math.PI * 2) p.a0 += Math.PI * 2;
      while (p.a1 - p.a0 < 0) p.a0 -= Math.PI * 2;
      p.d = p.ring / Math.max(1, ring - 1);
    }
  }
  const RC = Math.max(gap, (files.at(-1)?.r0 ?? 0) + gap / 2); // the rings' radius
  const SPREAD = 0.5; // the film: fast for 0.15 s (half a screen width a second), nearly still by 0.3 s
  function fileAt(p, t) {
    const q = easeOut(seg(t, BURST + p.d * 0.04, BURST + p.d * 0.04 + SPREAD));
    const r = lerp(p.r0, p.r1, q), a = lerp(p.a0, p.a1, q);
    return { x: Math.cos(a) * r, y: 0, z: Math.sin(a) * r, q };
  }
  // In the window the camera looks straight down, far enough that the rings fill 60% of the grown
  // window; at the burst it rushes down and tilts to look across the floor, then drifts in slowly.
  function filesCam(t, W, H) {
    const D0 = (RC * focal(W, H)) / (0.255 * W);
    const go = easeOut(seg(t, BURST, BURST + 0.7)), rest = seg(t, BURST + 0.5, BOW0), bow = easeInOut(seg(t, BOW0, BOW1));
    const e = lerp(lerp(89.5, 55, go), 9, bow), yaw = lerp(0, -0.06, go) - 0.04 * rest + 0.1 * bow;
    const D = lerp(lerp(D0, 1500, go) - 130 * rest, 2400, easeIn(seg(t, BOW0, BOW1 + 0.1)));
    return makeCam(e, yaw, D, { x: 0, y: lerp(0, -260, bow), z: 0 }, W, H);
  }
  function drawFile(proj, p, c, alpha) {
    const h = S / 2;
    const TL = proj({ x: c.x - h, y: 0, z: c.z - h }), TR = proj({ x: c.x + h, y: 0, z: c.z - h }), BL = proj({ x: c.x - h, y: 0, z: c.z + h });
    ctx.save();
    if (!through(TL, TR, BL)) { ctx.restore(); return; }
    ctx.globalAlpha = alpha;
    ctx.beginPath(); ctx.roundRect(0, 0, 100, 100, 10); ctx.save(); ctx.clip();
    ctx.fillStyle = "#1d1d20"; ctx.fillRect(0, 0, 100, 100);
    const img = p.it.img;
    if (img) { const w = img.naturalWidth || img.width, hh = img.naturalHeight || img.height, sd = Math.min(w, hh); ctx.drawImage(img, (w - sd) / 2, (hh - sd) / 2, sd, sd, 0, 0, 100, 100); }
    ctx.restore();
    ctx.lineWidth = 1.2; ctx.strokeStyle = "rgba(255,255,255,0.16)"; ctx.beginPath(); ctx.roundRect(0.5, 0.5, 99, 99, 10); ctx.stroke();
    if (p.it.title) { ctx.globalAlpha = alpha * 0.55; ctx.fillStyle = "#c9cbd0"; ctx.font = `500 11px ${font}`; ctx.textAlign = "center"; ctx.fillText(p.it.title.slice(0, 20), 50, 117); }
    ctx.restore();
  }

  // the box (the window): a dark rounded card with a faint rim and a soft shadow (AxiA's own card)
  function drawBox(b, alpha) {
    ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalAlpha = alpha;
    const r = Math.min(16, b.h * 0.08);
    ctx.shadowColor = "rgba(0,0,0,0.6)"; ctx.shadowBlur = 24; ctx.shadowOffsetY = 6;
    ctx.fillStyle = "rgb(30,30,33)"; ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, r); ctx.fill();
    ctx.shadowColor = "transparent";
    const g = ctx.createLinearGradient(0, b.y, 0, b.y + b.h); // translucent grey glass, lighter at the top
    g.addColorStop(0, "rgba(255,255,255,0.10)"); g.addColorStop(1, "rgba(255,255,255,0.03)");
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.3)"; ctx.lineWidth = 1; ctx.stroke();
    ctx.restore();
  }
  const winAt = (t, W, H) => { // the window: small, then 85% of the width in 0.34 s, nearly evenly
    const w0 = W * 0.12, g = easeOutSine(seg(t, WIN0, WIN1)), w = lerp(w0, W * 0.85, g), h = w / 1.62;
    const pop = easeOut(seg(t, INTO0 - 0.35, INTO0)); // it opens just before the plates fly in
    const k = lerp(0.85, 1, pop), ww = w * k, hh = h * k;
    return { x: W / 2 - ww / 2, y: H / 2 - hh / 2, w: ww, h: hh, a: pop * (1 - seg(t, WIN1, WIN1 + 0.06)), g };
  };

  // ---------- frame ----------
  let start = performance.now(), skipFrom = null, landed = false, raf = 0, ended = false;
  const time = () => {
    if (opts.freezeAt != null) return opts.freezeAt;
    const t = (performance.now() - start) / 1000;
    return skipFrom == null ? t : SKIP_TO + (t - skipFrom); // skipFrom: seconds in, when skipped
  };

  function draw(t) {
    dpr = window.devicePixelRatio || 1;
    const W = canvas.clientWidth, H = canvas.clientHeight;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = W * dpr; canvas.height = H * dpr; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
    const win = winAt(t, W, H), wcx = W / 2, wcy = H / 2;

    // ---- the window (under the plates that fly into it) ----
    if (win.a > 0) drawBox(win, win.a);

    // ---- C: the references; inside the window until its frame drops ----
    if (t > INTO0 + 0.15) {
      view = { s: 1, tx: 0, ty: 0 };
      const inWin = t < BURST;
      if (inWin) { const s = win.w / (W * 0.85); view = { s, tx: wcx - wcx * s, ty: wcy - wcy * s }; } // the rings grow with the window
      const proj = filesCam(Math.max(t, WIN0), W, H);
      const appear = easeInOut(seg(t, INTO0 + 0.15, INTO1 + 0.05)), sink = seg(t, BOW0, BOW1);
      ctx.save();
      if (inWin) { ctx.beginPath(); ctx.roundRect(win.x, win.y, win.w, win.h, Math.min(16, win.h * 0.08)); ctx.clip(); }
      const list = files.map((p) => { const c = fileAt(p, t); return { p, c, z: proj(c).z }; });
      list.sort((a, b) => b.z - a.z);
      const zFar = list[0]?.z ?? 1, zNear = list[list.length - 1]?.z ?? 1;
      for (const L of list) {
        const depth = (L.z - zNear) / Math.max(1, zFar - zNear);
        const alpha = appear * (1 - clamp01(sink * 1.6 - (1 - depth) * 0.6));
        if (alpha <= 0.01) continue;
        if (L.c.q > 0.02 && L.c.q < 0.9) for (const lag of [0.03, 0.015]) drawFile(proj, L.p, fileAt(L.p, t - lag), alpha * 0.18); // motion trail
        drawFile(proj, L.p, L.c, alpha);
      }
      ctx.restore();
      view = { s: 1, tx: 0, ty: 0 };
    }

    // ---- A + B: the glass plates, then into the box ----
    if (t < INTO1) {
      const tg = Math.min(t, GLASS_END);
      const proj = glassCam(tg, W, H);
      view = { s: 1, tx: 0, ty: 0 };
      const list = plates.map((p) => { const st = plateAt(p, tg, W); return { p, ...st, P: proj(st.c) }; });
      list.sort((a, b) => b.P.z - a.P.z);
      let zMin = Infinity, zMax = -Infinity;
      for (const L of list) { zMin = Math.min(zMin, L.P.z); zMax = Math.max(zMax, L.P.z); }
      const fadeIn = lerp(0.6, 1, easeOut(seg(t, 0, 0.08)));
      for (const L of list) {
        const f = easeIn(seg(t, L.p.flyAt, L.p.flyAt + 0.38)); // B: into the box, picking up speed
        if (f >= 1) continue;
        const depth = (L.P.z - zMin) / Math.max(1, zMax - zMin); // far ones dimmer (depth of field)
        const a = fadeIn * lerp(1, 0.4, depth * (1 - L.q * 0.75)) * (1 - seg(f, 0.7, 1));
        if (a <= 0.01) continue;
        const s = lerp(1, 0.08, f);
        view = { s, tx: lerp(L.P.x, wcx, f) - L.P.x * s, ty: lerp(L.P.y, wcy, f) - L.P.y * s };
        if (f > 0) { ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, H); if (f > 0.55) { ctx.beginPath(); ctx.roundRect(win.x, win.y, win.w, win.h, 12); } ctx.clip(); }
        drawPlate(proj, L.p, L.c, L.theta, a);
        if (f > 0) ctx.restore();
      }
      view = { s: 1, tx: 0, ty: 0 };
    }
  }

  function loop() {
    const t = time();
    draw(t);
    if (!landed && t >= LAND_AT) { landed = true; opts.onLand?.(); }
    canvas.style.opacity = String(1 - easeInOut(seg(t, BOW1 - 0.6, OPENING_S)));
    if (t >= OPENING_S && opts.freezeAt == null) { if (!ended) { ended = true; opts.onEnd?.(); } return; }
    raf = requestAnimationFrame(loop);
  }
  if (opts.freezeAt == null || opts.autoplay !== false) raf = requestAnimationFrame(loop);

  return {
    skip() { if (skipFrom == null && time() < SKIP_TO) skipFrom = (performance.now() - start) / 1000; },
    stop() { cancelAnimationFrame(raf); },
    drawAt: (t) => draw(t), // for checking a frame
  };
}

const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const norm = (a) => { const l = Math.hypot(a.x, a.y, a.z) || 1; return { x: a.x / l, y: a.y / l, z: a.z / l }; };
const lerp3 = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });
