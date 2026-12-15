// The opening before the map: the AxiA symbol appears where the map's centre is, and the map's own
// references pour out of it — one after another, fast, a shower — shoving each other apart as they
// fly, and land exactly where the map draws them, at the map's size. Then the map takes over: it is
// already there underneath with the same cards in the same places, and only its tags, their names
// and the lines fade in. So the shower *is* the map arriving.
// The camera starts close in (ZOOM_IN×), in perspective, as Lovelace shows its space: each card has
// a depth — near ones big and flung far out, past the edge of the screen; far ones small, near the
// middle. They stream out of the symbol, and on screen they never overlap: they knock each other
// aside. Then the camera pulls back and the depth flattens out, until it is the map at its own size.
//
// The motion is the graphic generator's (G:\AxiA\AxiA Graphic Generator), measured frame by frame
// from ManvsMachine's "Law & Order" for Legora: each card leaves with a burst of speed that dies away
// exponentially (time constant 0.12 s) — aimed so it would come to rest at its place; while fast it
// is streaked. Overlapping cards are separated along the line between their centres (as
// lovelace-research.com does), half the overlap a pass, the push carrying on as outward speed only —
// so they shove without shaking. As each card slows it homes in on its exact place and shrinks to
// the map's size (eased like Lovelace's: 1 − e^(−dt/130 ms)).
//
// createOpening(canvas, targets, { bg, grey, onLand, onEnd }) -> { skip(), stop() }
//   targets: from the map (window px): [{ n (node, n.img), kind: "ref" | "hub" | "centre", x, y, size, corner, alpha }]

const LOGO_IN = 0.3;          // s: the symbol appears
const POUR_AT = 0.28;         // s: the shower starts
const POUR_S = 0.9;           // s: how long it pours — a burst, then it keeps streaming out as it spreads
const PLANE = 2.4;            // the cards lie on a tilted plane, as in the film: the near edge this many disc-radii from the lens (smaller: stronger perspective)
const FORESHORTEN = 0.78;     // and the plane, seen at an angle, is squashed this much top to bottom
const TAU = 0.12;             // s: braking time constant (the film's, as in the generator)
const ORBIT = 90;            // px: how far the camera drifts sideways at the start (near cards shift more than far ones)
const LINE_REF = 0.07, LINE_CENTRE = 0.12; // the map's line strengths (2D)
const PACK = 0.82;            // spacing of the pile, in card sizes (a sunflower spiral: even, no gaps, no overlaps)
const HOME_AFTER = 0.35;       // s after leaving: starts drifting to its place on the map
const HOME_S = 1.6;           // s: drifting fully in
const ZOOM_IN = 5.2;            // the camera starts this close in…
const PULL_AT = 0.38, PULL_S = 2.15; // …and pulls back to the map's own size from PULL_AT over PULL_S (s)
const FADE_S = 0.35;          // s: the overlay fades once the map has taken over
const LAST = PULL_AT + PULL_S + 0.8; // s: hand over by then at the latest

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeOutCubic = (v) => 1 - (1 - v) ** 3;
const easeInOutCubic = (v) => (v < 0.5 ? 4 * v * v * v : 1 - (-2 * v + 2) ** 3 / 2);
const easeInOutQuint = (v) => (v < 0.5 ? 16 * v ** 5 : 1 - (-2 * v + 2) ** 5 / 2); // a slower start and a softer stop
const zoomAt = (t) => ZOOM_IN + (1 - ZOOM_IN) * easeInOutQuint(clamp01((t - PULL_AT) / PULL_S)); // the camera pulling back
const SYMBOL_D = "M1000,19.7V5c0-3.6-3.7-6-7-4.6l-484.8,217.3c-5.2,2.3-11.2,2.3-16.4,0L7,.4C3.7-1,0,1.4,0,5v49.6C0,59.7,2,64.7,5.5,68.4l253.1,265.1c4.4,4.6,3.4,12.1-2,15.4L4.7,504.5C1.8,506.3,0,509.6,0,513v14.7c0,3.6,3.7,6,7,4.6l484.8-217.3c5.2-2.3,11.2-2.3,16.4,0l484.8,217.3c3.3,1.5,7-.9,7-4.6v-49.6c0-5.1-2-10.1-5.5-13.8l-253.1-265.1c-4.4-4.6-3.4-12.1,2-15.4L995.3,28.2c2.9-1.8,4.7-5,4.7-8.5Z";

export function createOpening(canvas, targets, opts = {}) {
  const ctx = canvas.getContext("2d");
  const SYMBOL = new Path2D(SYMBOL_D); // made here, in the browser (the page is also rendered on the server)
  const start = performance.now() / 1000;
  const centre = targets.find((o) => o.kind === "centre") ?? { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 };
  const cx = centre.x, cy = centre.y;
  // the references, nearest their place first (the middle fills, the edge is reached last)
  const refs = targets.filter((o) => o.kind === "ref").sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy));
  const cards = [];
  const byNode = new Map(targets.map((o) => [o.n, o]));
  let last = start, raf = 0, landedAt = null, out = 0;

  // A card: free position (fx, fy) in the map's units around the centre, a depth d, and its map
  // place (tx, ty). On screen it is at centre + position × zoom × perspective, where the perspective
  // (d) eases to 1 as the camera pulls back. Free flight is the generator's shower; knocks are
  // worked out on screen, so what you see never overlaps.
  const cam = (t) => { const e = easeInOutCubic(clamp01((t - PULL_AT) / PULL_S)); return { Z: ZOOM_IN + (1 - ZOOM_IN) * e, k: 1 - e }; };

  // The pour, as in the film. Cards leave the symbol one after another at an even rate, each a
  // golden angle round from the last, and the pile grows as a sunflower spiral: the newest card at
  // the middle, every earlier one pushed one step further out (radius ∝ √(cards after it)). So the
  // whole pile is shoved outward, evenly and without gaps or overlaps, by each card that arrives.
  // Each card eases to its place in the pile with the film's braking (0.12 s), then drifts to its
  // place on the map while the camera pulls back and the plane flattens out.
  const N = refs.length, size0 = refs.reduce((a, o) => a + o.size, 0) / Math.max(1, N) || 16;
  const step0 = size0 * PACK, Rend = step0 * Math.sqrt(N) || 1; // spiral step and final radius (map units)
  const spiral = (k, n) => { const r = step0 * Math.sqrt(Math.max(0, n - k - 0.5)), a = k * 2.39996; return { x: r * Math.cos(a), y: r * Math.sin(a) }; };
  // which card goes where: each slot (by its place in the finished pile) takes the reference whose
  // map place is nearest the same spot of the map, so the drift to the map is short
  const order = [];
  {
    const left = refs.map((o) => ({ o, x: o.x - cx, y: o.y - cy }));
    const rMap = Math.max(1, ...left.map((q) => Math.hypot(q.x, q.y)));
    for (let k = 0; k < N; k++) {
      const p = spiral(k, N);
      let best = 0, bs = Infinity;
      left.forEach((q, i) => { const d = Math.hypot(q.x / rMap - p.x / Rend, q.y / rMap - p.y / Rend); if (d < bs) { bs = d; best = i; } });
      order.push(left.splice(best, 1)[0].o);
    }
  }

  function emit(t) {
    const due = Math.min(N, Math.ceil(N * clamp01((t - POUR_AT) / POUR_S))); // an even stream
    while (out < N && out < due) {
      const o = order[out], k = out++;
      const h0 = t + HOME_AFTER, hs = Math.max(1.0, Math.min(HOME_S, PULL_AT + PULL_S - h0)); // in place when the camera is back
      cards.push({ o, k, tx: o.x - cx, ty: o.y - cy, h0, hs, fx: 0, fy: 0, born: t, g: 0.32, h: 0, px: null, py: null });
    }
  }

  function step(t, dt) {
    const C = cam(t), ease = 1 - Math.exp(-dt / TAU), n = out;
    const oa = 0.9 + t * 0.55, orb = { x: Math.cos(oa) * ORBIT * C.k, y: Math.sin(oa) * ORBIT * 0.5 * C.k };
    for (const c of cards) {
      const p = spiral(c.k, n);
      c.fx += (p.x - c.fx) * ease; c.fy += (p.y - c.fy) * ease;     // to its place in the pile, braking like the film
      c.g = 1 - (1 - c.g) * Math.exp(-dt / 0.16);                   // grows out of the symbol
      c.h = easeInOutCubic(clamp01((t - c.h0) / c.hs));              // 0 in the pile … 1 on the map
      // where it is in the map's units, then through the camera: on the tilted plane (near = lower = bigger)
      const wx = c.fx + (c.tx - c.fx) * c.h, wy = c.fy + (c.ty - c.fy) * c.h;
      const d = 1 / Math.max(0.35, 1 - (wy / (Rend * PLANE)) * C.k); // perspective of the plane, flattening as the camera settles
      const sq = 1 - (1 - FORESHORTEN) * C.k;
      c.S = C.Z * d;
      const par = d - 1;
      c.x = cx + wx * c.S + orb.x * par; c.y = cy + wy * sq * c.S + orb.y * par;
      c.size = c.o.size * c.g * c.S;
      c.depth = d; c.vis = true;
    }
  }

  function drawCard(c, x, y, size, alpha, dpr) {
    const r = size / 2, cr = size * Math.min(0.15, (c.o.corner || 0) / Math.max(1, c.o.size) || 0.14); // same rounding as the map's card
    ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalAlpha = clamp01(alpha);
    ctx.beginPath(); ctx.roundRect(x - r, y - r, size, size, cr);
    ctx.fillStyle = opts.grey || "#2a2a2d"; ctx.fill();
    const img = c.o.n.img;
    if (img) {
      ctx.clip();
      const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, sd = Math.min(iw, ih);
      ctx.drawImage(img, (iw - sd) / 2, (ih - sd) / 2, sd, sd, x - r, y - r, size, size);
    }
    ctx.restore();
  }

  function draw(t, dt) {
    const dpr = window.devicePixelRatio || 1, W = canvas.clientWidth, H = canvas.clientHeight;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = W * dpr; canvas.height = H * dpr; }
    if (t >= POUR_AT) emit(t);
    step(t, dt);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (landedAt == null) { ctx.fillStyle = opts.bg || "#000"; ctx.fillRect(0, 0, W, H); } // once the map has taken over, it shows through
    for (const c of cards) { // on-screen speed, for the streaks
      if (!c.vis) { c.px = null; continue; }
      c.dx = c.px == null || dt <= 0 ? 0 : c.x - c.px; c.dy = c.px == null || dt <= 0 ? 0 : c.y - c.py;
      c.v = dt > 0 ? Math.hypot(c.dx, c.dy) / dt : 0;
      c.px = c.x; c.py = c.y;
    }
    // the map's lines, already in the space: each card to its tags, the centre to every tag; they
    // come up as the camera settles, to exactly the map's strength when it takes over
    const C = cam(t), lineK = easeInOutCubic(clamp01((1 - C.k - 0.25) / 0.75));
    if (lineK > 0) {
      ctx.lineWidth = 1;
      const hubAt = (n) => { const o = byNode.get(n); return o ? { x: cx + (o.x - cx) * C.Z, y: cy + (o.y - cy) * C.Z } : null; };
      for (const c of cards) for (const par of c.o.n?.parents ?? []) {
        const h = hubAt(par); if (!h) continue;
        ctx.strokeStyle = `rgba(255,255,255,${LINE_REF * (c.o.alpha ?? 1) * lineK * clamp01(c.h * 1.4)})`;
        ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(h.x, h.y); ctx.stroke();
      }
      for (const par of centre.n?.parents ?? []) {
        const h = hubAt(par); if (!h) continue;
        ctx.strokeStyle = `rgba(255,255,255,${LINE_CENTRE * lineK})`;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(h.x, h.y); ctx.stroke();
      }
    }
    for (const c of cards.filter((c) => c.vis).sort((a, b) => a.depth - b.depth)) { // far ones first, near ones on top
      if (Math.abs(c.x - cx) > W + c.size || Math.abs(c.y - cy) > H + c.size) continue; // off screen
      const far = clamp01((1 - c.S / C.Z) / 0.4) * (1 - c.h); // far cards sit back in the dark
      const a = clamp01((t - c.born) / 0.04) * (c.o.alpha + (1 - c.o.alpha) * (1 - c.h)) * (1 - 0.55 * far), v = c.v;
      if (v > 80) { // motion blur: copies back along its path, as far as it moved in 1/25 s
        const m = Math.min(5, Math.ceil(v / 300)), len = Math.min(v / 25, c.size * 2.5), d = Math.hypot(c.dx, c.dy) || 1;
        for (let j = m; j >= 1; j--) drawCard(c, c.x - (c.dx / d) * len * (j / m), c.y - (c.dy / d) * len * (j / m), c.size, (a * 0.45) / (m + 1), dpr);
      }
      drawCard(c, c.x, c.y, c.size, a, dpr);
    }
    // the symbol: pops up, kicks as the shower leaves it, and shrinks with the camera into the map's
    // centre card — the same symbol image (white on black, 60% of its width, a touch below the middle)
    // — which fades in round it, so the hand-over is the same picture
    const pop = easeOutCubic(clamp01(t / LOGO_IN)), kick = 1 + 0.08 * Math.sin(Math.PI * clamp01((t - POUR_AT) / 0.22));
    if (centre.n && centre.size) {
      const fin = clamp01((1 - C.k - 0.75) / 0.25); // the last quarter of the pull-back
      if (fin > 0) {
        drawCard({ o: centre }, cx, cy, centre.size, easeInOutCubic(fin), dpr);
        ctx.save(); ctx.globalAlpha = 0.6 * easeInOutCubic(fin); ctx.strokeStyle = "rgba(255,255,255,0.3)"; ctx.lineWidth = 1;
        const r = centre.size / 2, cr = Math.min(0.15 * centre.size, centre.corner || 0);
        ctx.beginPath(); ctx.roundRect(cx - r - 5, cy - r - 5, centre.size + 10, centre.size + 10, cr + 5); ctx.stroke(); ctx.restore();
      }
    }
    const hEnd = centre.size ? centre.size * 0.32 : 22, hStart = 46;
    const h = (hEnd + (hStart - hEnd) * C.k) * pop * kick, w = (h * 1000) / 532.7;
    const sy = cy + (centre.size ? centre.size * 0.025 : 0) * (1 - C.k);
    ctx.save();
    ctx.setTransform((dpr * w) / 1000, 0, 0, (dpr * h) / 532.7, dpr * (cx - w / 2), dpr * (sy - h / 2));
    ctx.globalAlpha = pop; ctx.fillStyle = "#fff"; ctx.fill(SYMBOL);
    ctx.restore();
  }

  function loop() {
    const now = performance.now() / 1000, t = now - start, dt = Math.min(1 / 30, Math.max(0, now - last));
    last = now;
    draw(t, dt);
    const home = t >= PULL_AT + PULL_S && out >= order.length && cards.every((c) => c.h >= 1);
    if (landedAt == null && (home || t > LAST)) { landedAt = t; opts.onLand?.(); }
    if (landedAt != null) {
      canvas.style.opacity = String(1 - clamp01((t - landedAt) / FADE_S));
      if (t - landedAt >= FADE_S) { opts.onEnd?.(); return; }
    }
    raf = requestAnimationFrame(loop);
  }
  raf = requestAnimationFrame(loop);

  return {
    skip() { if (landedAt == null) { const t = performance.now() / 1000 - start; landedAt = t; opts.onLand?.(); } }, // straight to the map
    stop() { cancelAnimationFrame(raf); },
  };
}
