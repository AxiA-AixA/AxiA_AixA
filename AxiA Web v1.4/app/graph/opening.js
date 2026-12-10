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
const POUR_S = 1.0;           // s: how long it pours — a burst, then it keeps streaming out as it spreads
const EXTRA = 0.4;            // extra cards (the map's images again) that pour out too and drift off with the camera
const TAU = 0.12;             // s: braking time constant (the film's)
const KICK = [7, 11];         // leaving speed, in card-spacings a second (the generator's)
const HOME_AFTER = 0.5;       // s after leaving: starts drifting to its place on the map
const HOME_S = 1.6;           // s: drifting fully in
const ZOOM_IN = 4.5;            // the camera starts this close in…
const PULL_AT = 0.7, PULL_S = 2.5; // …and pulls back to the map's own size from PULL_AT over PULL_S (s)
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
  let last = start, raf = 0, landedAt = null, out = 0;

  // Everything below is on screen. A card's free flight is the generator's shower exactly (same
  // kick, same braking, same shoves, same growth out of the click point), at the size the card has
  // through the zoomed-in camera. Then it drifts to where the camera shows its map place, and that
  // place itself comes in as the camera pulls back — so it ends exactly on the map.
  const Z0 = ZOOM_IN;
  // what pours: the map's references, with a few extra cards (their images again) mixed in
  const queue = refs.map((o) => ({ o, extra: false }));
  const nx = Math.round(refs.length * EXTRA);
  for (let i = 0; i < nx && refs.length; i++) queue.splice(Math.floor(((i + 0.5) / nx) * queue.length) + 1, 0, { o: refs[Math.floor(Math.random() * refs.length)], extra: true });
  const place = (c, Z) => ({ x: cx + (c.o.x - cx) * Z, y: cy + (c.o.y - cy) * Z, size: c.o.size * Z });

  function emit(t) {
    const due = Math.min(queue.length, Math.ceil(queue.length * clamp01((t - POUR_AT) / POUR_S) ** 0.7)); // a burst, then it keeps coming
    while (out < due) {
      const { o, extra } = queue[out++];
      const a = extra ? Math.random() * Math.PI * 2 : Math.atan2(o.y - cy, o.x - cx) + (Math.random() - 0.5) * 0.6; // towards its place, loosely
      const size = o.size * Z0, speed = size * 2.2 * (KICK[0] + Math.random() * (KICK[1] - KICK[0]));
      // its drift to the map ends with the camera's pull-back, however late it left
      const h0 = t + HOME_AFTER, hs = Math.max(0.8, Math.min(HOME_S, PULL_AT + PULL_S - h0));
      cards.push({ o, extra, h0, hs, fx: cx + Math.cos(a) * 2, fy: cy + Math.sin(a) * 2, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, born: t, g: 0.32, h: 0, px: null, py: null });
    }
  }

  function step(t, dt) {
    const damp = Math.exp(-dt / TAU), Z = zoomAt(t);
    for (const c of cards) {
      c.vx *= damp; c.vy *= damp;
      c.fx += c.vx * dt; c.fy += c.vy * dt;
      c.g = 1 - (1 - c.g) * Math.exp(-dt / 0.16); // grows out of the symbol, as in the generator
      if (c.extra) { // no place on the map: it rides the camera out and fades
        const k = Z / Z0; c.h = 0;
        c.size = c.o.size * Z * c.g; c.x = cx + (c.fx - cx) * k; c.y = cy + (c.fy - cy) * k;
        c.fade = clamp01((Z - 1) / (Z0 - 1) * 1.6);
        continue;
      }
      c.h = easeInOutQuint(clamp01((t - c.h0) / c.hs)); // 0 free … 1 on its place
      const p = place(c, Z);
      c.size = p.size * c.g;
      c.x = c.fx + (p.x - c.fx) * c.h; c.y = c.fy + (p.y - c.fy) * c.h;
    }
    // shoves between free cards (the generator's: separate along the centre line, push kept as outward speed)
    const cell = 80, grid = new Map();
    cards.forEach((c, i) => { if (c.h < 1) { const k = `${Math.floor(c.fx / cell)},${Math.floor(c.fy / cell)}`; (grid.get(k) ?? grid.set(k, []).get(k)).push(i); } });
    for (const [k, list] of grid) {
      const [gx, gy] = k.split(",").map(Number);
      for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
        const other = grid.get(`${gx + ox},${gy + oy}`);
        if (!other) continue;
        for (const i of list) for (const j of other) {
          if (j <= i) continue;
          const a = cards[i], b = cards[j], free = (1 - a.h) * (1 - b.h);
          if (free <= 0.02) continue;
          const r = ((a.size + b.size) / 2) * 1.08 + 3;
          let dx = b.fx - a.fx, dy = b.fy - a.fy;
          if (Math.abs(dx) >= r || Math.abs(dy) >= r) continue;
          let dist = Math.hypot(dx, dy);
          if (dist < 0.5) { dx = Math.cos(2.399 * j); dy = Math.sin(2.399 * j); dist = 1; }
          const ux = dx / dist, uy = dy / dist, need = (Math.min(r / (Math.abs(ux) || 1e-6), r / (Math.abs(uy) || 1e-6)) - dist) * free;
          if (need <= 0) continue;
          const wa = 0.5 + 0.3 * Math.sign(Math.hypot(b.vx, b.vy) - Math.hypot(a.vx, a.vy)), ma = need * wa, mb = need * (1 - wa);
          a.fx -= ux * ma; a.fy -= uy * ma; b.fx += ux * mb; b.fy += uy * mb;
          if (dt > 0) for (const [c, m, sx, sy] of [[a, ma, -ux, -uy], [b, mb, ux, uy]]) { // it slides on a little, outward
            const qx = c.fx - cx, qy = c.fy - cy, ql = Math.hypot(qx, qy) || 1, o = (sx * qx + sy * qy) / ql;
            if (o > 0) { const add = (m * o * 0.55) / dt; c.vx += (qx / ql) * add; c.vy += (qy / ql) * add; }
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
    const Z = zoomAt(t);
    for (const c of cards) { // on-screen speed, for the streaks
      c.v = c.px == null || dt <= 0 ? Math.hypot(c.vx, c.vy) : Math.hypot(c.x - c.px, c.y - c.py) / dt;
      c.dx = c.px == null || dt <= 0 ? c.vx : c.x - c.px; c.dy = c.px == null || dt <= 0 ? c.vy : c.y - c.py;
      c.px = c.x; c.py = c.y;
    }
    for (const c of [...cards].sort((a, b) => a.v - b.v)) { // fast ones on top
      if (Math.abs(c.x - cx) > W + 200 || Math.abs(c.y - cy) > H + 200) continue; // far off screen
      const a = clamp01((t - c.born) / 0.04) * (c.extra ? c.fade : c.o.alpha + (1 - c.o.alpha) * (1 - c.h)), v = c.v;
      if (a <= 0.01) continue;
      if (v > 80) { // motion blur: copies back along its path, as far as it moved in 1/25 s
        const m = Math.min(5, Math.ceil(v / 300)), len = Math.min(v / 25, c.size * 2.5), d = Math.hypot(c.dx, c.dy) || 1;
        for (let j = m; j >= 1; j--) drawCard(c, c.x - (c.dx / d) * len * (j / m), c.y - (c.dy / d) * len * (j / m), c.size, (a * 0.45) / (m + 1), dpr);
      }
      drawCard(c, c.x, c.y, c.size, a, dpr);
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
    const home = t >= PULL_AT + PULL_S && out >= queue.length && cards.every((c) => c.extra || c.h >= 1);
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
