// The opening before the map, in AxiA's colours (black, translucent greys), copying two
// ManvsMachine films for Legora move for move:
//
// A. Glass plates (the glass slide of "File Under…"), 0 – 5.95 s
//    0.00  the plates stand edge-on, thin slivers of light, and turn to face you one after another
//    0.40  a full field of translucent plates floats and drifts slowly sideways, overlapping
//    4.40  the camera rises to look down at an angle while the plates sort themselves by tone into
//          six neat rows, a block, done at 5.9
// B. Into the box, 5.95 – 6.6 s: a dark box closes round the block, the block settles into it and
//    the box shrinks to a small card in the middle.
// C. The files (the opening of "Law & Order"), the box as their window, from 6.35 s: the references
//    sit inside it on rings; the window grows to fill the screen as the camera rushes in, its edges
//    fall away and the references spin out as one vortex onto a tilted floor, braking long, until
//    they cover the screen; they rest, then the floor bows down into the dark, the map fades in
//    (onLand) and the film ends (onEnd).
// Drawn on a 2D canvas with its own camera (perspective; flat things drawn through the affine of three
// projected corners). freezeAt / drawAt draw a given moment, for checking frames.

const GLASS_END = 5.95, BOX_END = 6.6, C0 = 6.35;
export const OPENING_S = C0 + 4.3;
const LAND_AT = C0 + 3.25;
const SKIP_TO = C0 + 3.0;

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeOutExpo = (v) => (v >= 1 ? 1 : 1 - 2 ** (-10 * v));
const easeOut = (v) => 1 - (1 - v) ** 3;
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
  let view = { s: 1, tx: 0, ty: 0 }; // an extra 2D scale/shift applied after projection (the block into the box)

  // ---------- a camera: elevation (deg), yaw, distance, look-at point ----------
  function makeCam(e, yaw, D, look, W, H) {
    const el = rad(Math.min(89.5, e));
    const pos = { x: look.x + Math.sin(yaw) * Math.cos(el) * D, y: look.y + Math.sin(el) * D, z: look.z + Math.cos(yaw) * Math.cos(el) * D };
    const f = norm({ x: look.x - pos.x, y: look.y - pos.y, z: look.z - pos.z });
    const r = norm(cross(f, { x: 0, y: 1, z: 0 })), u = cross(r, f);
    const F = Math.max(W, H * 1.5) * 0.92;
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
  const PW = 120, PH = 132, HR = PH / PW, NP = 150, ROWS = 6;
  const plates = Array.from({ length: NP }, (_, i) => {
    const tone = rnd(i, 7);
    return {
      x: lerp(-1150, 1450, rnd(i, 1)), y: lerp(-430, 430, rnd(i, 2)), z: lerp(-760, 380, rnd(i, 3)),
      tone, row: Math.min(ROWS - 1, Math.floor(tone * ROWS)), ph: rnd(i, 4) * 6.28,
      turnAt: 0.02 + rnd(i, 5) * 0.32, tilt: (rnd(i, 6) - 0.5) * 0.35,
    };
  });
  // the block: six rows by tone, the plates standing close one behind another along each row
  const byRow = Array.from({ length: ROWS }, () => []);
  for (const p of plates) byRow[p.row].push(p);
  byRow.forEach((row, k) => row.sort((a, b) => a.x - b.x).forEach((p, j) => {
    p.block = { x: (j - (row.length - 1) / 2) * 24, y: 0, z: (k - (ROWS - 1) / 2) * 110 };
    p.sortAt = 4.4 + rnd(j, k + 11) * 0.35;
  }));
  // where a plate is, and how far it is turned from facing you (0 = facing; π/2 = edge-on)
  function plateAt(p, t) {
    const drift = Math.min(t, 4.4);
    const free = { x: p.x - 62 * drift, y: p.y + Math.sin(drift * 0.9 + p.ph) * 14, z: p.z };
    const turn = (1 - easeOut(seg(t, p.turnAt, p.turnAt + 0.42))) * (Math.PI / 2);
    const q = easeInOut(seg(t, p.sortAt, p.sortAt + 1.15));
    return { c: q > 0 ? lerp3(free, p.block, q) : free, theta: turn + p.tilt * (1 - q), q };
  }
  function glassCam(t, W, H) {
    const q = easeInOut(seg(t, 4.35, 5.85));
    return makeCam(lerp(3, 30, q), lerp(0, -0.62, q), lerp(1500, 1250, q), { x: 0, y: lerp(0, -20, q), z: 0 }, W, H);
  }
  function drawPlate(proj, p, c, theta, alpha) {
    const hw = PW / 2, hh = PH / 2, ux = Math.cos(theta), uz = Math.sin(theta);
    const TL = proj({ x: c.x - ux * hw, y: c.y + hh, z: c.z - uz * hw });
    const TR = proj({ x: c.x + ux * hw, y: c.y + hh, z: c.z + uz * hw });
    const BL = proj({ x: c.x - ux * hw, y: c.y - hh, z: c.z - uz * hw });
    ctx.save();
    if (Math.abs(ux) < 0.06) { // edge-on: a sliver of light
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalAlpha = alpha * 0.8; ctx.strokeStyle = "rgba(235,236,240,0.85)"; ctx.lineWidth = 1.4;
      const mx = (TR.x - TL.x) / 2, my = (TR.y - TL.y) / 2;
      ctx.beginPath(); ctx.moveTo(TL.x + mx, TL.y + my); ctx.lineTo(BL.x + mx, BL.y + my); ctx.stroke();
      ctx.restore(); return;
    }
    if (!through(TL, TR, BL, HR)) { ctx.restore(); return; }
    const g = Math.round(lerp(70, 205, p.tone));
    ctx.globalAlpha = alpha;
    // the glass: a faint body, a bright rim, and a second rim a little behind for thickness
    ctx.strokeStyle = `rgba(255,255,255,${0.16 + 0.12 * p.tone})`; ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.roundRect(4, 4, 100, 100 * HR, 16); ctx.stroke();
    ctx.fillStyle = `rgba(${g},${g},${g + 4},${0.1 + 0.1 * p.tone})`;
    ctx.beginPath(); ctx.roundRect(0, 0, 100, 100 * HR, 16); ctx.fill();
    const sheen = ctx.createLinearGradient(0, 0, 100, 100 * HR);
    sheen.addColorStop(0, "rgba(255,255,255,0.16)"); sheen.addColorStop(0.5, "rgba(255,255,255,0.02)"); sheen.addColorStop(1, "rgba(255,255,255,0.08)");
    ctx.fillStyle = sheen; ctx.fill();
    ctx.strokeStyle = `rgba(255,255,255,${0.42 + 0.35 * p.tone})`; ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.roundRect(0.6, 0.6, 98.8, 100 * HR - 1.2, 16); ctx.stroke();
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
  const BURST = 0.35, SPREAD = 0.95;
  function fileAt(p, tc) {
    const q = easeOutExpo(seg(tc, BURST + p.d * 0.08, BURST + p.d * 0.08 + SPREAD));
    const r = lerp(p.r0, p.r1, q), a = lerp(p.a0, p.a1, q);
    return { x: Math.cos(a) * r, y: 0, z: Math.sin(a) * r, q };
  }
  function filesCam(tc, W, H) {
    const go = easeOutExpo(seg(tc, BURST, BURST + 1.1)), rest = seg(tc, 1.4, 3.0), bow = easeInOut(seg(tc, 3.0, 4.2));
    const e = lerp(lerp(89, 54, go), 9, bow), yaw = lerp(0.18, 0, go) - 0.05 * rest + 0.1 * bow;
    const D = lerp(lerp(6000, 1500, go) - 110 * rest, 2400, easeIn(seg(tc, 3.0, 4.3)));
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

  // the box: a dark rounded card with a faint rim (AxiA's own card)
  function drawBox(b, alpha, fillA = 1) {
    ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalAlpha = alpha;
    ctx.fillStyle = `rgba(22,22,24,${fillA})`; ctx.strokeStyle = "rgba(255,255,255,0.18)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, Math.min(18, b.h * 0.1)); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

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
    const cx = W / 2, cy = H / 2;
    const small = { w: Math.min(260, W * 0.24), h: Math.min(180, H * 0.22) };
    small.x = cx - small.w / 2; small.y = cy - small.h / 2;

    // ---- A + B: glass, then into the box ----
    if (t < BOX_END) {
      const tg = Math.min(t, GLASS_END);
      view = { s: 1, tx: 0, ty: 0 };
      const proj = glassCam(tg, W, H);
      let list = plates.map((p) => { const s = plateAt(p, tg); return { p, ...s, P: proj(s.c) }; });
      const into = easeInOut(seg(t, GLASS_END, BOX_END));
      let box = null;
      if (t > GLASS_END - 0.2) { // the box round the block: from just around it to the small card
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const L of list) { const r = 70 * L.P.k; x0 = Math.min(x0, L.P.x - r); x1 = Math.max(x1, L.P.x + r); y0 = Math.min(y0, L.P.y - r); y1 = Math.max(y1, L.P.y + r); }
        const around = { x: x0 - 28, y: y0 - 28, w: x1 - x0 + 56, h: y1 - y0 + 56 };
        const s = Math.min(small.w / around.w, small.h / around.h);
        box = { x: lerp(around.x, small.x, into), y: lerp(around.y, small.y, into), w: lerp(around.w, small.w, into), h: lerp(around.h, small.h, into) };
        // the block shrinks with the box, centred in it
        const k = lerp(1, s, into), acx = around.x + around.w / 2, acy = around.y + around.h / 2;
        view = { s: k, tx: box.x + box.w / 2 - acx * k, ty: box.y + box.h / 2 - acy * k };
        list = plates.map((p) => { const s2 = plateAt(p, tg); return { p, ...s2, P: proj(s2.c) }; });
        drawBox(box, seg(t, GLASS_END - 0.2, GLASS_END + 0.15), 0.35 + 0.65 * into);
      }
      ctx.save();
      if (box) { ctx.beginPath(); ctx.roundRect(box.x, box.y, box.w, box.h, 18); ctx.clip(); }
      list.sort((a, b) => b.P.z - a.P.z);
      let zMin = Infinity, zMax = -Infinity;
      for (const L of list) { zMin = Math.min(zMin, L.P.z); zMax = Math.max(zMax, L.P.z); }
      const fadeIn = easeOut(seg(t, 0, 0.06)), fadeOut = 1 - seg(t, C0 - 0.1, BOX_END);
      for (const L of list) {
        const depth = (L.P.z - zMin) / Math.max(1, zMax - zMin); // far ones dimmer (depth of field)
        const a = fadeIn * fadeOut * lerp(1, 0.45, depth * (1 - L.q * 0.7));
        if (a > 0.01) drawPlate(proj, L.p, L.c, L.theta, a);
      }
      ctx.restore();
      view = { s: 1, tx: 0, ty: 0 };
    }

    // ---- C: the files, the box as their window ----
    const tc = t - C0;
    if (tc > 0) {
      view = { s: 1, tx: 0, ty: 0 };
      const proj = filesCam(tc, W, H);
      const appear = easeInOut(seg(tc, 0, 0.3)), sink = seg(tc, 3.0, 4.2);
      // the window: the small box grows to nearly fill the screen with the rush, then falls away
      const grow = easeOutExpo(seg(tc, BURST - 0.05, BURST + 0.3));
      const win = { w: lerp(small.w, W * 0.86, grow), h: lerp(small.h, H * 0.82, grow) };
      win.x = cx - win.w / 2; win.y = cy - win.h / 2;
      const winA = 1 - seg(tc, BURST + 0.22, BURST + 0.45);
      if (winA > 0) drawBox(win, winA, 0.9 * winA);
      ctx.save();
      if (winA > 0.02 && grow < 0.98) { ctx.beginPath(); ctx.roundRect(win.x, win.y, win.w, win.h, 18); ctx.clip(); }
      const list = files.map((p) => { const c = fileAt(p, tc); return { p, c, z: proj(c).z }; });
      list.sort((a, b) => b.z - a.z);
      const zFar = list[0]?.z ?? 1, zNear = list[list.length - 1]?.z ?? 1;
      for (const L of list) {
        const depth = (L.z - zNear) / Math.max(1, zFar - zNear);
        const alpha = appear * (1 - clamp01(sink * 1.6 - (1 - depth) * 0.6));
        if (alpha <= 0.01) continue;
        if (L.c.q > 0 && L.c.q < 0.9) for (const lag of [0.03, 0.015]) drawFile(proj, L.p, fileAt(L.p, tc - lag), alpha * 0.18);
        drawFile(proj, L.p, L.c, alpha);
      }
      ctx.restore();
    }
  }

  function loop() {
    const t = time();
    draw(t);
    if (!landed && t >= LAND_AT) { landed = true; opts.onLand?.(); }
    canvas.style.opacity = String(1 - easeInOut(seg(t, C0 + 3.6, OPENING_S)));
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
