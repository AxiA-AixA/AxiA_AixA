// The opening before the map: the AxiA symbol appears in the middle and the library's references
// pour out of it — one after another, fast, a shower — each new one shoving the ones already out
// further away, so the pile spreads by knocking into itself. Then it fades and the map shows through.
//
// The motion is the graphic generator's (G:\AxiA\AxiA Graphic Generator), measured frame by frame
// from ManvsMachine's "Law & Order" for Legora: each card leaves with a burst of speed that dies away
// exponentially (time constant 0.12 s); while fast it is small and streaked. Overlapping cards are
// separated along the line between their centres (as lovelace-research.com does), half the overlap
// a pass, and the push carries on as outward speed only — so cards shove each other without shaking.
//
// createOpening(canvas, items, { font, onLand, onEnd }) -> { skip(), stop(), drawAt(t) }
//   items: [{ img (filled in when loaded), title }]
//   onLand: the map starts fading in under it; onEnd: the opening is gone.

const LOGO_IN = 0.3;          // s: the symbol appears
const POUR_AT = 0.28;         // s: the shower starts
const POUR_S = 0.9;           // s: how long it pours (most of it early)
const LAND_AT = 1.9;          // s: the map starts to show through
const FADE_S = 0.75;          // s: the opening fades away
export const OPENING_S = LAND_AT + FADE_S;
const TAU = 0.12;             // s: braking time constant (the film's)
const SIZE = 46;              // px: a card's side
const MAX = 120;              // cards in the shower

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeOutCubic = (v) => 1 - (1 - v) ** 3;
const easeInOut = (v) => (v < 0.5 ? 4 * v * v * v : 1 - (-2 * v + 2) ** 3 / 2);
const SYMBOL_D = ("M1000,19.7V5c0-3.6-3.7-6-7-4.6l-484.8,217.3c-5.2,2.3-11.2,2.3-16.4,0L7,.4C3.7-1,0,1.4,0,5v49.6C0,59.7,2,64.7,5.5,68.4l253.1,265.1c4.4,4.6,3.4,12.1-2,15.4L4.7,504.5C1.8,506.3,0,509.6,0,513v14.7c0,3.6,3.7,6,7,4.6l484.8-217.3c5.2-2.3,11.2-2.3,16.4,0l484.8,217.3c3.3,1.5,7-.9,7-4.6v-49.6c0-5.1-2-10.1-5.5-13.8l-253.1-265.1c-4.4-4.6-3.4-12.1,2-15.4L995.3,28.2c2.9-1.8,4.7-5,4.7-8.5Z");

export function createOpening(canvas, items, opts = {}) {
  const ctx = canvas.getContext("2d");
  const SYMBOL = new Path2D(SYMBOL_D); // made here, in the browser (the page is also rendered on the server, which has no Path2D)
  const cards = [];
  const start = performance.now() / 1000;
  let last = start, raf = 0, landed = false, ended = false, fadeFrom = LAND_AT, out = 0, spin = Math.random() * Math.PI * 2;
  const n = Math.min(MAX, Math.max(items.length, 1));

  function emit(t, cx, cy) {
    const due = Math.min(n, Math.ceil(n * Math.sqrt(clamp01((t - POUR_AT) / POUR_S)))); // a burst, then a trickle
    while (out < due) {
      const k = out++, a = spin + k * 2.39996 + (Math.random() - 0.5) * 0.6; // golden angle: round, no gaps
      const speed = SIZE * 2.2 * (7 + Math.random() * 4);
      cards.push({ x: cx + Math.cos(a) * 2, y: cy + Math.sin(a) * 2, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, it: items[k % items.length], born: t, size: 0.32 });
    }
  }

  function step(dt, cx, cy) {
    const damp = Math.exp(-dt / TAU);
    for (const c of cards) {
      c.size = 1 - (1 - c.size) * Math.exp(-dt / 0.16);
      c.vx *= damp; c.vy *= damp;
      c.x += c.vx * dt; c.y += c.vy * dt;
    }
    const R = (SIZE * 1.1) / 2 + 3;
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) {
        const a = cards[i], b = cards[j], r = R * (a.size + b.size);
        let dx = b.x - a.x, dy = b.y - a.y;
        if (Math.abs(dx) >= r || Math.abs(dy) >= r) continue;
        let dist = Math.hypot(dx, dy);
        if (dist < 0.5) { dx = Math.cos(2.399 * j); dy = Math.sin(2.399 * j); dist = 1; }
        const ux = dx / dist, uy = dy / dist, need = Math.min(r / (Math.abs(ux) || 1e-6), r / (Math.abs(uy) || 1e-6)) - dist;
        if (need <= 0) continue;
        // the faster card pushes, the slower one is shoved more; half the overlap a pass
        const wa = 0.5 + 0.3 * Math.sign(Math.hypot(b.vx, b.vy) - Math.hypot(a.vx, a.vy)), ma = need * wa, mb = need * (1 - wa);
        a.x -= ux * ma * 0.5; a.y -= uy * ma * 0.5; b.x += ux * mb * 0.5; b.y += uy * mb * 0.5;
        // the shove carries on as speed, outward from the symbol only, never sideways
        if (dt > 0) for (const [c, m, sx, sy] of [[a, ma, -ux, -uy], [b, mb, ux, uy]]) {
          const ox = c.x - cx, oy = c.y - cy, ol = Math.hypot(ox, oy) || 1, o = (sx * ox + sy * oy) / ol;
          if (o > 0) { const add = (m * o * 0.55) / dt; c.vx += (ox / ol) * add; c.vy += (oy / ol) * add; }
        }
      }
    }
  }

  function drawCard(c, x, y, k, alpha, dpr) {
    ctx.save();
    ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * x, dpr * y);
    ctx.globalAlpha = clamp01(alpha);
    const w = SIZE, r = w * 0.14;
    ctx.beginPath(); ctx.roundRect(-w / 2, -w / 2, w, w, r);
    ctx.fillStyle = "#1c1c1f"; ctx.fill();
    const img = c.it?.img;
    if (img) {
      ctx.save(); ctx.clip();
      const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, sd = Math.min(iw, ih);
      ctx.drawImage(img, (iw - sd) / 2, (ih - sd) / 2, sd, sd, -w / 2, -w / 2, w, w);
      ctx.restore();
    }
    ctx.lineWidth = 1; ctx.strokeStyle = "rgba(255,255,255,0.16)"; ctx.stroke();
    ctx.restore();
  }

  function draw(t, dt) {
    const dpr = window.devicePixelRatio || 1, W = canvas.clientWidth, H = canvas.clientHeight;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = W * dpr; canvas.height = H * dpr; }
    const cx = W / 2, cy = H / 2;
    if (t >= POUR_AT) emit(t, cx, cy);
    step(dt, cx, cy);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
    const speed = (c) => Math.hypot(c.vx, c.vy);
    for (const c of [...cards].sort((a, b) => speed(a) - speed(b))) { // fast ones on top
      const k = c.size, a = clamp01((t - c.born) / 0.04), v = speed(c);
      if (v > 80) { // motion blur: copies back along its path, as far as it moved in 1/25 s
        const m = Math.min(5, Math.ceil(v / 300)), len = Math.min(v / 25, SIZE * 2.5);
        for (let j = m; j >= 1; j--) drawCard(c, c.x - (c.vx / v) * len * (j / m), c.y - (c.vy / v) * len * (j / m), k, (a * 0.45) / (m + 1), dpr);
      }
      drawCard(c, c.x, c.y, k, a * (v > 700 ? 0.8 : 1), dpr);
    }
    // the symbol, on top: it pops up, gives a small kick as the shower leaves it, and stays
    const pop = easeOutCubic(clamp01(t / LOGO_IN)), kick = 1 + 0.08 * Math.sin(Math.PI * clamp01((t - POUR_AT) / 0.22));
    const h = 26 * pop * kick, w = (h * 1000) / 532.7;
    ctx.save();
    ctx.setTransform((dpr * w) / 1000, 0, 0, (dpr * h) / 532.7, dpr * (cx - w / 2), dpr * (cy - h / 2));
    ctx.globalAlpha = pop; ctx.fillStyle = "#f2f2f4"; ctx.shadowColor = "rgba(0,0,0,0.8)"; ctx.shadowBlur = 30;
    ctx.fill(SYMBOL);
    ctx.restore();
  }

  function loop() {
    const now = performance.now() / 1000, t = now - start, dt = Math.min(1 / 30, Math.max(0, now - last));
    last = now;
    draw(t, dt);
    if (!landed && t >= fadeFrom) { landed = true; opts.onLand?.(); }
    canvas.style.opacity = String(1 - easeInOut(clamp01((t - fadeFrom) / FADE_S)));
    if (t >= fadeFrom + FADE_S) { if (!ended) { ended = true; opts.onEnd?.(); } return; }
    raf = requestAnimationFrame(loop);
  }
  raf = requestAnimationFrame(loop);

  return {
    skip() { const t = performance.now() / 1000 - start; if (t < fadeFrom) fadeFrom = t; }, // fade out from here
    stop() { cancelAnimationFrame(raf); },
    drawAt: (t) => draw(t, 1 / 60), // for checking a frame (advances the shower by one step)
  };
}
