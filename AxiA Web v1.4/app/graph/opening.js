// The opening before the map: the AxiA symbol appears where the map's centre is, and the map's own
// references pour out of it — one after another, fast, a shower — shoving each other apart as they
// fly, and land exactly where the map draws them, at the map's size. Then the map takes over: it is
// already there underneath with the same cards in the same places, and only its tags, their names
// and the lines fade in. So the shower *is* the map arriving.
// The camera starts close in (ZOOM_IN×), so the shower is big — cards the size of the screen's
// references — and pulls back while the cards settle, until it is the map at its own size.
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
const POUR_S = 0.85;          // s: how long it pours (most of it early)
const TAU = 0.12;             // s: braking time constant (the film's)
const HOME_AFTER = 0.3;       // s after leaving: starts homing in on its place
const HOME_S = 0.55;          // s: homing fully in
const FLY = 1.6;              // while flying a card is this many times its size on the map (min 18 px, before the zoom)
const ZOOM_IN = 3.2;          // the camera starts this close in…
const PULL_AT = 0.55, PULL_S = 1.9; // …and pulls back to the map's own size from PULL_AT over PULL_S (s)
const FADE_S = 0.35;          // s: the overlay fades once the map has taken over
const LAST = PULL_AT + PULL_S + 0.6; // s: hand over by then at the latest

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeOutCubic = (v) => 1 - (1 - v) ** 3;
const easeInOutCubic = (v) => (v < 0.5 ? 4 * v * v * v : 1 - (-2 * v + 2) ** 3 / 2);
const zoomAt = (t) => ZOOM_IN + (1 - ZOOM_IN) * easeInOutCubic(clamp01((t - PULL_AT) / PULL_S)); // the camera pulling back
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
  let last = start, raf = 0, landedAt = null, out = 0;

  function emit(t) {
    const due = Math.min(refs.length, Math.ceil(refs.length * Math.sqrt(clamp01((t - POUR_AT) / POUR_S)))); // a burst, then a trickle
    while (out < due) {
      const o = refs[out++], dx = o.x - cx, dy = o.y - cy, dist = Math.hypot(dx, dy) || 1;
      // aimed at its place: with speed dying away at TAU it would stop right there (a little scatter)
      const a = Math.atan2(dy, dx) + (Math.random() - 0.5) * 0.35, speed = (dist / TAU) * (0.85 + Math.random() * 0.3);
      cards.push({ o, x: cx, y: cy, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, born: t, fly: Math.max(18, o.size * FLY) });
    }
  }

  function step(t, dt) {
    const damp = Math.exp(-dt / TAU), ease = 1 - Math.exp(-(dt * 1000) / 130);
    for (const c of cards) {
      c.h = easeOutCubic(clamp01((t - c.born - HOME_AFTER) / HOME_S)); // 0 flying free … 1 at home
      c.vx *= damp; c.vy *= damp;
      c.x += c.vx * dt; c.y += c.vy * dt;
      if (c.h > 0) { const k = ease * c.h; c.x += (c.o.x - c.x) * k; c.y += (c.o.y - c.y) * k; c.vx *= 1 - c.h; c.vy *= 1 - c.h; }
      const grow = easeOutCubic(clamp01((t - c.born) / 0.25));
      c.size = (0.35 + 0.65 * grow) * (c.fly + (c.o.size - c.fly) * c.h); // small out of the symbol, big in flight, map size at home
    }
    // shoves, between cards still flying (spatial grid, so hundreds stay quick)
    const cell = 48, grid = new Map();
    cards.forEach((c, i) => { if (c.h < 1) { const k = `${Math.floor(c.x / cell)},${Math.floor(c.y / cell)}`; (grid.get(k) ?? grid.set(k, []).get(k)).push(i); } });
    for (let pass = 0; pass < 3; pass++) {
      for (const [k, list] of grid) {
        const [gx, gy] = k.split(",").map(Number);
        for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
          const other = grid.get(`${gx + ox},${gy + oy}`);
          if (!other) continue;
          for (const i of list) for (const j of other) {
            if (j <= i) continue;
            const a = cards[i], b = cards[j], free = (1 - a.h) * (1 - b.h), r = ((a.size + b.size) / 2) * 0.55 + 2;
            if (free <= 0.02) continue;
            let dx = b.x - a.x, dy = b.y - a.y;
            if (Math.abs(dx) >= r || Math.abs(dy) >= r) continue;
            let dist = Math.hypot(dx, dy);
            if (dist < 0.5) { dx = Math.cos(2.399 * j); dy = Math.sin(2.399 * j); dist = 1; }
            const ux = dx / dist, uy = dy / dist, need = (Math.min(r / (Math.abs(ux) || 1e-6), r / (Math.abs(uy) || 1e-6)) - dist) * free;
            if (need <= 0) continue;
            const wa = 0.5 + 0.3 * Math.sign(Math.hypot(b.vx, b.vy) - Math.hypot(a.vx, a.vy)), ma = need * wa, mb = need * (1 - wa);
            a.x -= ux * ma * 0.5; a.y -= uy * ma * 0.5; b.x += ux * mb * 0.5; b.y += uy * mb * 0.5;
            if (dt > 0) for (const [c, m, sx, sy] of [[a, ma, -ux, -uy], [b, mb, ux, uy]]) { // the shove carries on outward only
              const qx = c.x - cx, qy = c.y - cy, ql = Math.hypot(qx, qy) || 1, o = (sx * qx + sy * qy) / ql;
              if (o > 0) { const add = (m * o * 0.55) / dt; c.vx += (qx / ql) * add; c.vy += (qy / ql) * add; }
            }
          }
        }
      }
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
    // through the camera: everything scaled by Z about the centre (Z falls from ZOOM_IN to 1)
    const Z = zoomAt(t), sx = (x) => cx + (x - cx) * Z, sy = (y) => cy + (y - cy) * Z;
    const speed = (c) => Math.hypot(c.vx, c.vy);
    for (const c of [...cards].sort((a, b) => speed(a) - speed(b))) { // fast ones on top
      const a = clamp01((t - c.born) / 0.04) * (c.o.alpha + (1 - c.o.alpha) * Math.max(1 - c.h, (Z - 1) / (ZOOM_IN - 1))), v = speed(c) * Z;
      if (c.size * Z * 2 < -100 || Math.abs(sx(c.x) - cx) > W + 200 || Math.abs(sy(c.y) - cy) > H + 200) continue; // far off screen
      if (v > 80) { // motion blur: copies back along its path, as far as it moved in 1/25 s
        const m = Math.min(5, Math.ceil(v / 300)), len = Math.min(v / 25, c.size * Z * 2.5);
        for (let j = m; j >= 1; j--) drawCard(c, sx(c.x) - (c.vx / speed(c)) * len * (j / m), sy(c.y) - (c.vy / speed(c)) * len * (j / m), c.size * Z, (a * 0.45) / (m + 1), dpr);
      }
      drawCard(c, sx(c.x), sy(c.y), c.size * Z, a * (v > 700 ? 0.8 : 1), dpr);
    }
    // the symbol, on top until the map takes over: pops up, kicks as the shower leaves it
    if (landedAt == null) {
      const pop = easeOutCubic(clamp01(t / LOGO_IN)), kick = 1 + 0.08 * Math.sin(Math.PI * clamp01((t - POUR_AT) / 0.22));
      const h = 22 * pop * kick * Math.max(1, Math.sqrt(zoomAt(t))), w = (h * 1000) / 532.7;
      ctx.save();
      ctx.setTransform((dpr * w) / 1000, 0, 0, (dpr * h) / 532.7, dpr * (cx - w / 2), dpr * (cy - h / 2));
      ctx.globalAlpha = pop; ctx.fillStyle = "#f2f2f4"; ctx.fill(SYMBOL);
      ctx.restore();
    }
  }

  function loop() {
    const now = performance.now() / 1000, t = now - start, dt = Math.min(1 / 30, Math.max(0, now - last));
    last = now;
    draw(t, dt);
    const home = t >= PULL_AT + PULL_S && out >= refs.length && cards.every((c) => c.h >= 1 && Math.hypot(c.x - c.o.x, c.y - c.o.y) < 0.6);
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
