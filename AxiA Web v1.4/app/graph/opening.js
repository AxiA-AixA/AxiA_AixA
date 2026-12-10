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
const POUR_S = 0.8;           // s: how long it pours — a burst, then it keeps streaming out as it spreads
const NEAR = [0.65, 3.0];       // perspective scale of a card: far … near (most are middling, a few come very close)
const TAU = 0.2;              // s: braking time constant — longer than the film's, so cards glide rather than snap
const KICK = [5.5, 8];         // leaving speed, in card-spacings a second (the generator's)
const ORBIT = 150;            // px: how far the camera drifts sideways at the start (near cards shift more than far ones)
const LINE_REF = 0.07, LINE_CENTRE = 0.12; // the map's line strengths (2D)
const GAP = 6;                // px on screen between knocking cards
const HOME_AFTER = 0.14;       // s after leaving: starts drifting to its place on the map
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

  function emit(t) {
    const due = Math.min(refs.length, Math.ceil(refs.length * clamp01((t - POUR_AT) / POUR_S) ** 0.6)); // streams out of the middle
    while (out < due) {
      const o = refs[out++], tx = o.x - cx, ty = o.y - cy;
      const a = Math.atan2(ty, tx) + (Math.random() - 0.5) * 0.8; // towards its place, loosely
      const speed = o.size * 2.2 * (KICK[0] + Math.random() * (KICK[1] - KICK[0]));
      const d = NEAR[0] + (NEAR[1] - NEAR[0]) * Math.random() ** 1.7;
      const h0 = t + HOME_AFTER, hs = Math.max(1.0, Math.min(HOME_S, PULL_AT + PULL_S - h0)); // in place when the camera is back
      cards.push({ o, tx, ty, d, h0, hs, fx: Math.cos(a), fy: Math.sin(a), vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, born: t, g: 0.32, h: 0, px: null, py: null });
    }
  }

  function step(t, dt) {
    const damp = Math.exp(-dt / TAU), C = cam(t);
    for (const c of cards) {
      c.vx *= damp; c.vy *= damp;
      c.fx += c.vx * dt; c.fy += c.vy * dt;
      c.g = 1 - (1 - c.g) * Math.exp(-dt / 0.16); // grows out of the symbol, as in the generator
      c.h = easeInOutCubic(clamp01((t - c.h0) / c.hs)); // 0 free … 1 on its place
      c.S = C.Z * (1 + (c.d - 1) * C.k);           // screen scale: zoom × perspective
    }
    // knocks, on screen: separate along the line between centres until they only just touch; the
    // push is kept as outward speed, so a knocked card slides on a little (the generator's)
    for (let pass = 0; pass < 3; pass++) {
      const cell = 140, grid = new Map(), sx = [], sy = [], sz = [];
      cards.forEach((c, i) => {
        sx[i] = c.fx * c.S; sy[i] = c.fy * c.S; sz[i] = c.o.size * c.S * c.g;
        if (c.h < 0.9) { const k = `${Math.floor(sx[i] / cell)},${Math.floor(sy[i] / cell)}`; (grid.get(k) ?? grid.set(k, []).get(k)).push(i); }
      });
      for (const [k, list] of grid) {
        const [gx, gy] = k.split(",").map(Number);
        for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
          const other = grid.get(`${gx + ox},${gy + oy}`);
          if (!other) continue;
          for (const i of list) for (const j of other) {
            if (j <= i) continue;
            const a = cards[i], b = cards[j], free = Math.min(1 - a.h, 1 - b.h);
            const r = (sz[i] + sz[j]) / 2 + GAP;
            let dx = sx[j] - sx[i], dy = sy[j] - sy[i];
            if (Math.abs(dx) >= r || Math.abs(dy) >= r) continue;
            let dist = Math.hypot(dx, dy);
            if (dist < 0.5) { dx = Math.cos(2.399 * j); dy = Math.sin(2.399 * j); dist = 1; }
            const ux = dx / dist, uy = dy / dist, need = (Math.min(r / (Math.abs(ux) || 1e-6), r / (Math.abs(uy) || 1e-6)) - dist) * free;
            if (need <= 0) continue;
            // the bigger (nearer) card gives way less
            const wa = clamp01(sz[j] / (sz[i] + sz[j]) + 0.25 * Math.sign(Math.hypot(b.vx, b.vy) - Math.hypot(a.vx, a.vy))), ma = need * wa, mb = need * (1 - wa);
            a.fx -= (ux * ma) / a.S; a.fy -= (uy * ma) / a.S; b.fx += (ux * mb) / b.S; b.fy += (uy * mb) / b.S;
            sx[i] -= ux * ma; sy[i] -= uy * ma; sx[j] += ux * mb; sy[j] += uy * mb;
            if (pass === 0 && dt > 0) for (const [c, m, qx, qy] of [[a, ma, -ux, -uy], [b, mb, ux, uy]]) { // slides on, outward only
              const ql = Math.hypot(c.fx, c.fy) || 1, o = (qx * c.fx + qy * c.fy) / ql;
              if (o > 0) { const add = (m * o * 0.55) / c.S / dt; c.vx += (c.fx / ql) * add; c.vy += (c.fy / ql) * add; }
            }
          }
        }
      }
    }
    const oa = 0.9 + t * 0.55, orb = { x: Math.cos(oa) * ORBIT * C.k, y: Math.sin(oa) * ORBIT * 0.5 * C.k };
    for (const c of cards) { // where it shows: free on screen, drifting to its place on the map
      const fx = c.fx * c.S, fy = c.fy * c.S, px = c.tx * C.Z, py = c.ty * C.Z;
      // the camera drifts round as it pulls back: a near card shifts more than a far one (parallax)
      const par = c.S / C.Z - 1, ox = orb.x * par, oy = orb.y * par;
      c.x = cx + fx + ox + (px - fx - ox) * c.h; c.y = cy + fy + oy + (py - fy - oy) * c.h;
      c.size = c.o.size * c.g * (c.S + (C.Z - c.S) * c.h);
      c.depth = c.S; c.vis = true;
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
    const home = t >= PULL_AT + PULL_S && out >= refs.length && cards.every((c) => c.h >= 1);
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
