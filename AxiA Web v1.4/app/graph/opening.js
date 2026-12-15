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
// More than the map's own references pour out (POUR_N): the newest pictures in the library ("extra")
// and, where the library is short of pictures (someone new), glowing white dots — the brand's motif.
// Those don't belong on the map: as the camera pulls back they gather back into the symbol and fade.
//
// createOpening(canvas, targets, { bg, grey, font, full, onLand, onEnd }) -> { skip(), stop() }
// full: first visit — before the pour, the slogan scene (see drawIntro); otherwise straight to the pour.
//   targets: from the map (window px): [{ n (node, n.img), kind: "ref" | "hub" | "centre", x, y, size, corner, alpha }]

const SPEED = 2;              // the whole film runs this much faster than the timings below (feedback: twice as fast)
const POUR_N = 300;           // cards in the pour: the map's references, then the library's newest pictures, then glowing dots
const LOGO_IN = 0.3;          // s: the symbol appears
const POUR_AT = 0.28;         // s: the shower starts
const POUR_S = 1.8;           // s: how long it pours: a burst that slows to a trickle (the film: 14 → 340 files in ~0.5 s, then still)
const PLANE = 2.4;            // the cards lie on a tilted plane, as in the film: the near edge this many disc-radii from the lens (smaller: stronger perspective)
const FORESHORTEN = 0.78;     // and the plane, seen at an angle, is squashed this much top to bottom
const TAU = 0.12;             // s: braking time constant (the film's, as in the generator)
const ORBIT = 90;            // px: how far the camera drifts sideways at the start (near cards shift more than far ones)
const LINE_REF = 0.07, LINE_CENTRE = 0.12; // the map's line strengths (2D)
const PACK = 1.3;             // spacing of the pile, in card sizes: a sunflower spiral, cards never touch (≤ 1.1 would still be clear)
const HOME_AFTER = 0.35;       // s after leaving: starts drifting to its place on the map
const HOME_S = 1.6;           // s: drifting fully in
const ZOOM_IN = 1.8;            // the camera starts this close in…
// The map's own 2D ⇄ 3D move sets every timing below: the curve MOVE (0.6, 0, 0.1, 1), 0.76 s, and the
// outside setting off up to 0.18 s after the middle.
const MOVE_S = 0.76, MOVE_LAG = 0.18;
const PULL_AT = POUR_AT + POUR_S + 0.3, PULL_S = MOVE_S + MOVE_LAG; // …and pulls back to the map's own size, with the cards going home
const FADE_S = 0.35;          // s: the overlay fades once the map has taken over
const LAST = PULL_AT + PULL_S + 0.8; // s: hand over by then at the latest

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOutCubic = (v) => 1 - (1 - v) ** 3;
const easeInOutCubic = (v) => (v < 0.5 ? 4 * v * v * v : 1 - (-2 * v + 2) ** 3 / 2);
const easeInOutQuint = (v) => (v < 0.5 ? 16 * v ** 5 : 1 - (-2 * v + 2) ** 5 / 2); // a slower start and a softer stop
const zoomAt = (t) => ZOOM_IN + (1 - ZOOM_IN) * easeInOutQuint(clamp01((t - PULL_AT) / PULL_S)); // the camera pulling back
const SYMBOL_D = "M1000,19.7V5c0-3.6-3.7-6-7-4.6l-484.8,217.3c-5.2,2.3-11.2,2.3-16.4,0L7,.4C3.7-1,0,1.4,0,5v49.6C0,59.7,2,64.7,5.5,68.4l253.1,265.1c4.4,4.6,3.4,12.1-2,15.4L4.7,504.5C1.8,506.3,0,509.6,0,513v14.7c0,3.6,3.7,6,7,4.6l484.8-217.3c5.2-2.3,11.2-2.3,16.4,0l484.8,217.3c3.3,1.5,7-.9,7-4.6v-49.6c0-5.1-2-10.1-5.5-13.8l-253.1-265.1c-4.4-4.6-3.4-12.1,2-15.4L995.3,28.2c2.9-1.8,4.7-5,4.7-8.5Z";

import { MOVE, SPRITE, SPRITE_L, bezier, sprite as spriteOf, prewarm } from "./motion";

export function createOpening(canvas, targets, opts = {}) {
  const ctx = canvas.getContext("2d");
  const SYMBOL = new Path2D(SYMBOL_D); // made here, in the browser (the page is also rendered on the server)
  const clock = () => (performance.now() / 1000) * SPEED;
  const start = clock();
  const centre = targets.find((o) => o.kind === "centre") ?? { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 };
  const cx = centre.x, cy = centre.y;
  // the references, nearest their place first (the middle fills, the edge is reached last)
  const refs = targets.filter((o) => o.kind === "ref").sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy));
  const extras = targets.filter((o) => o.kind === "extra"); // still loading when it pours out: it comes out as a dot
  const cards = [];
  const byNode = new Map(targets.map((o) => [o.n, o]));
  let last = start, el = 0, raf = 0, landedAt = null, out = 0; // el: film time, which waits out any stall (a busy page) rather than skipping ahead

  // A card: free position (fx, fy) in the map's units around the centre, a depth d, and its map
  // place (tx, ty). On screen it is at centre + position × zoom × perspective, where the perspective
  // (d) eases to 1 as the camera pulls back. Free flight is the generator's shower; knocks are
  // worked out on screen, so what you see never overlaps.
  // the pull-back uses the interface's move curve: a slow start, a long soft landing
  // The zoom runs in log space, so it shrinks at an even pace to the eye (linear zoom rushes the middle
  // and crawls at the end), on a gentle version of the move curve.
  const PULL = MOVE;
  const cam = (t) => { const e = PULL(clamp01((t - PULL_AT) / PULL_S)); return { Z: Math.pow(ZOOM_IN, 1 - e), k: 1 - e }; };

  // The pour, as in the film. Cards come out of the symbol one after another at an even rate, each a
  // golden angle round from the last, and lie in a sunflower spiral: the newest at the middle, every
  // earlier one pushed out as the next arrives (radius ∝ √(cards after it)). The count runs on
  // smoothly, so the whole pile flows outward continuously — fast near the middle, slowing as it
  // spreads, like the film's braking — and no two cards ever overlap: a new card grows out of the
  // middle into the room the others have just made. Then they all drift to their places on the map
  // together while the camera pulls back and the plane flattens out.
  const N = refs.length, sizeMax = Math.max(1, ...refs.map((o) => o.size), ...extras.map((o) => o.size));
  // What pours: the map's references first, then the library's newest pictures, then dots up to POUR_N
  const pics = [...refs.slice(0, POUR_N), ...extras].slice(0, POUR_N);
  const MR = pics.filter((o) => o.kind === "ref").length; // map references in the pour (any more come up in place)
  const dotSize = () => sizeMax * (0.1 + 0.3 * Math.random() ** 3); // mostly small, a few bright big ones
  const dots = Array.from({ length: POUR_N - pics.length }, () => ({ kind: "dot", n: null, x: cx, y: cy, alpha: 0, corner: 0 }));
  const M = POUR_N;
  let paint = null; // off-screen canvas the slogan letters are painted on
  // many small cards: the pile reaches about the edge of the screen while the camera is close in
  const W0 = canvas.clientWidth || innerWidth, H0 = canvas.clientHeight || innerHeight;
  const STEP0 = (0.5 * Math.max(W0, H0)) / ZOOM_IN / Math.sqrt(M + 1.6);
  // a card a little narrower than the gap to its neighbours (≈1.9 steps apart), shrinking to map size as it settles
  const FILL = Math.max(0.5, Math.min(6, (STEP0 * 1.15) / sizeMax));
  // The pour, re-measured from the Legora film (blob tracking, 1.36–1.9 s): files come out of one
  // point and the field fills in ~0.5 s; between frames a file moves about the same distance whatever
  // its distance from the source — so it is not a disc growing from the middle (inner ones fast, outer
  // ones slow) but files pushed outward in lines: each newcomer comes in right at the source and
  // shoves the whole line ahead of it one place out. Here: lines (rays) leave the AxiA symbol all
  // round; every new card appears right beside the symbol at the foot of its ray, and as it grows into
  // its place it pushes every card further out on that ray exactly one place — the gap it opens is
  // exactly its own size, so cards never overlap and you see each shove travel down the line.
  // Successive cards go to rays far apart (golden order), so the shoves ripple all round the symbol.
  // Only the cards nearest the centre pour (the film's field is a few hundred files; a thousand would
  // have to fly); the rest of the map comes up in place round them as the camera pulls back.
  const symMap0 = ((46 * 1000) / 532.7 / 2 + 6) / ZOOM_IN;             // the symbol's half-width in the pile (map units)
  const STEP = STEP0;                   // the sunflower step: each card gets π·STEP² of room, neighbours ≈1.9·STEP apart
  const CORE = 1.6;                                                     // places' worth of room round the symbol: a new card comes in right there
  const PUSH = MOVE, PUSH_D = MOVE_S;                                   // a shove: the map's move — slow start, long soft landing
  const flowP = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : (1 - Math.exp(-u / 0.42)) / (1 - Math.exp(-1 / 0.42)));
  const bornAt = []; for (let j = 0; j < M; j++) { const y = (j + 0.5) / M; bornAt.push(POUR_AT + POUR_S * -0.42 * Math.log(1 - y * (1 - Math.exp(-1 / 0.42)))); }
  // Evenly, as a sunflower: card k sits at the golden angle k·137.5° and at the radius that leaves
  // every card the same room (area) — so the spacing between neighbours looks the same everywhere and
  // no two ever touch. Each newcomer comes in right beside the symbol and, as it grows, adds its room
  // there: everything already out is pushed outward by exactly that much (eased, so each arrival is
  // a visible shove that travels outward through the pile).
  let after = new Float32Array(M), own = new Float32Array(M), afterAt = -1;                         // after[k]: how much room the cards after k have made so far
  function room(t) {
    if (afterAt === t) return; afterAt = t;
    let acc = 0;
    for (let k = M - 1; k >= 0; k--) { after[k] = acc; own[k] = PUSH(clamp01((t - bornAt[k]) / PUSH_D)); acc += own[k]; }
  }
  const Rpile = Math.sqrt(STEP * STEP * (M + CORE) + symMap0 * symMap0), Rend = Rpile;
  function pilePos(k, t, symR = symMap0) {
    let n, e = 1;
    if (t === Infinity) n = M - 1 - k; else { room(t); n = after[k]; e = own[k]; }
    // a newcomer slides out from under the symbol into its place (e: 0 → 1) while the room it takes
    // pushes the others out — so it comes out shoving
    const r = Math.sqrt(STEP * STEP * (n + CORE * e) + (symR * (0.25 + 0.75 * e)) ** 2), a = k * 2.39996;
    return { x: Math.cos(a) * r, y: Math.sin(a) * r };
  }
  const spiral = (k) => pilePos(k, Infinity); // the finished pile
  const flow = flowP;
  // into the map gradually: the drift starts while the last cards are still trickling out and runs
  // as long as the camera's pull-back, on a gentle in-out curve — one continuous spread, not a cut
  const HOME_AT = PULL_AT;                          // everyone goes to the map together, from here…
  const SETTLE = bezier(0.42, 0, 0.3, 1);

  const HOME_LEN = Math.max(0.9, PULL_AT + PULL_S - HOME_AT); // …until the camera is back
  // which card goes where: each map reference takes the place in the finished pile nearest its own
  // spot on the map, so its drift to the map is short; pictures and dots fill the other places at random
  const order = new Array(M);
  {
    const free = new Set(Array.from({ length: M }, (_, k) => k)), P = [...free].map(spiral);
    const mine = pics.filter((o) => o.kind === "ref");
    const rMap = Math.max(1, ...mine.map((o) => Math.hypot(o.x - cx, o.y - cy)));
    for (const o of mine) {
      let best = -1, bs = Infinity;
      for (const k of free) { const d = Math.hypot((o.x - cx) / rMap - P[k].x / Rpile, (o.y - cy) / rMap - P[k].y / Rpile); if (d < bs) { bs = d; best = k; } }
      order[best] = o; free.delete(best);
    }
    const rest = [...pics.filter((o) => o.kind !== "ref"), ...dots];
    for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
    let i = 0; for (const k of free) order[k] = rest[i++];
  }
  let count = 0, restOut = false; // cards out so far

  let pileFront = 0; // px from the middle: how far the pile reaches along the slogan's line

  function emit(t) {
    while (out < M && bornAt[out] <= t) {
      const o = order[out], k = out++;
      const home = o.kind === "ref"; // map references land on the map; pictures and dots gather into the symbol
      const dot = !home && !o.n?.img; // a dot, or a picture that hasn't loaded yet
      cards.push({ o, k, dot, ds: dot ? dotSize() : 0, tx: home ? o.x - cx : 0, ty: home ? o.y - cy : 0, born: bornAt[k], h: 0, px: null, py: null });
    }
    count = out;
    // the rest of the map: already in its place, coming up round the pile as the camera pulls back
    if (!restOut && out === M && MR < N && t >= HOME_AT) {
      for (const o of refs.slice(MR)) cards.push({ o, k: -1, rest: true, tx: o.x - cx, ty: o.y - cy, born: HOME_AT, h: 1, g: 0.6, px: null, py: null });
      restOut = true;
    }
  }

  function step(t, dt) {
    const C = cam(t);
    // the room the symbol takes (it is drawn at a set size on screen, so in the pile's units it is
    // bigger while the camera is close); the pile keeps clear of it
    const symHpx = (centre.size ? centre.size * 0.32 : 22) + (46 - (centre.size ? centre.size * 0.32 : 22)) * C.k;
    const symR = ((symHpx * 1000) / 532.7 / 2 + 6) / C.Z;
    const oa = 0.9 + t * 0.55, orb = { x: Math.cos(oa) * ORBIT * C.k, y: Math.sin(oa) * ORBIT * 0.5 * C.k };
    // 0 in the pile … 1 on the map: the same move curve, the outside setting off a little after the
    // middle (up to 0.18 s), so the pile stretches as it goes and gathers as it lands
    for (const c of cards) {
      const p = c.rest ? { x: c.tx, y: c.ty } : pilePos(c.k, t, symR);
      c.g = c.rest ? 1 : PUSH(clamp01((t - c.born) / PUSH_D)); // grows out from under the symbol exactly as it pushes the others
      const far = clamp01(Math.hypot(c.tx, c.ty) / (Rend || 1));
      const h = c.rest ? 1 : MOVE(clamp01((t - HOME_AT - MOVE_LAG * far) / MOVE_S));
      // the rest of the map comes up as a wave travelling outward from the pile, each card fading and
      // growing into its place over 0.9 s — the map spreads out from the pour instead of switching on
      c.fade = c.rest ? MOVE(clamp01((t - HOME_AT - MOVE_LAG * far) / MOVE_S)) : 1;
      if (c.rest) c.g = 0.6 + 0.4 * c.fade;
      c.h = h;
      const wx = p.x + (c.tx - p.x) * h, wy = p.y + (c.ty - p.y) * h;
      // through the camera: on the tilted plane (near = lower = bigger), flattening as the camera settles
      const d = 1; // no perspective: every gap looks the same size (a perspective plane made the near side look sparser)
      const sq = 1;
      c.S = C.Z * d;
      const par = d - 1;
      c.x = cx + wx * c.S + orb.x * par; c.y = cy + wy * sq * c.S + orb.y * par;
      c.size = (c.dot ? c.ds : c.o.size * (c.rest ? c.g : c.g + (1 - c.g) * h) * (FILL + (1 - FILL) * h)) * c.S
        * (c.o.kind === "ref" ? 1 : 1 - 0.75 * h); // gathering into the symbol, smaller as they go
      c.sq = sq; // the card lies on the plane: foreshortened with it, so neighbours never touch
      c.depth = d; c.vis = true;
    }
    let reach = 0;
    for (const c of cards) if (Math.abs(c.y - cy) < c.size / 2 + 30) reach = Math.max(reach, Math.abs(c.x - cx) + c.size / 2);
    pileFront += (reach - pileFront) * (1 - Math.exp(-(dt || 0.016) / 0.14));
  }

  // Small cards are drawn from a 64 px sprite made off the main thread (motion.js); start them all now
  prewarm(pics.map((o) => o.n?.img).filter(Boolean));
  // a glowing dot (the brand's motif, as in the graphic generator): a bright core in a soft glow
  let glowSprite = null;
  const glow = () => {
    if (glowSprite) return glowSprite;
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const x = c.getContext("2d"), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.16, "rgba(255,255,255,1)"); g.addColorStop(0.2, "rgba(255,255,255,0.22)");
    g.addColorStop(0.4, "rgba(255,255,255,0.05)"); g.addColorStop(0.7, "rgba(255,255,255,0)"); // a crisp point, a short glow
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    return (glowSprite = c);
  };

  function drawCard(c, x, y, size, alpha, dpr) {
    if (c.dot) {
      const s4 = size * 4; // the glow reaches well past the core
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalAlpha = clamp01(alpha); ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(glow(), x - s4 / 2, y - s4 / 2, s4, s4);
      ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1;
      return;
    }
    const hy = size * (c.sq ?? 1) / 2; // half height: the card foreshortened with the plane it lies on
    const r = size / 2, cr = size * Math.min(0.15, (c.o.corner || 0) / Math.max(1, c.o.size) || 0.14); // same rounding as the map's card
    if (size * dpr <= SPRITE_L * 1.15) { // big cards from a 128 px sprite (made when first needed), not the photo clipped every frame
      const sp = c.o.n?.img ? spriteOf(c.o.n.img, size * dpr <= SPRITE * 1.15 ? SPRITE : SPRITE_L) : null;
      if (sp) { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalAlpha = clamp01(alpha); ctx.drawImage(sp, x - r, y - hy, size, hy * 2); ctx.globalAlpha = 1; return; }
    }
    ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalAlpha = clamp01(alpha);
    ctx.beginPath(); ctx.roundRect(x - r, y - hy, size, hy * 2, cr);
    ctx.fillStyle = opts.grey || "#2a2a2d"; ctx.fill();
    const img = c.o.n.img;
    if (img) {
      ctx.clip();
      const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, sd = Math.min(iw, ih);
      ctx.drawImage(img, (iw - sd) / 2, (ih - sd) / 2, sd, sd, x - r, y - hy, size, hy * 2);
    }
    ctx.restore();
  }

  function draw(t, dt) {
    const dpr = Math.min(1.5, window.devicePixelRatio || 1), W = canvas.clientWidth, H = canvas.clientHeight;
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
      // one path per strength (a thousand separate strokes a frame made the pull-back stutter)
      const hubs = new Map(), paths = new Map();
      for (const c of cards) for (const par of c.o.kind === "ref" ? c.o.n?.parents ?? [] : []) {
        let h = hubs.get(par); if (h === undefined) hubs.set(par, (h = hubAt(par)));
        if (!h) continue;
        const a = Math.round(LINE_REF * (c.o.alpha ?? 1) * lineK * clamp01(c.h * 1.4) * 400) / 400;
        if (a <= 0) continue;
        let p = paths.get(a); if (!p) paths.set(a, (p = new Path2D()));
        p.moveTo(c.x, c.y); p.lineTo(h.x, h.y);
      }
      for (const [a, p] of paths) { ctx.strokeStyle = `rgba(255,255,255,${a})`; ctx.stroke(p); }
      for (const par of centre.n?.parents ?? []) {
        const h = hubAt(par); if (!h) continue;
        ctx.strokeStyle = `rgba(255,255,255,${LINE_CENTRE * lineK})`;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(h.x, h.y); ctx.stroke();
      }
    }
    for (const c of cards.filter((c) => c.vis).sort((a, b) => a.depth - b.depth)) { // far ones first, near ones on top
      if (Math.abs(c.x - cx) > W + c.size || Math.abs(c.y - cy) > H + c.size) continue; // off screen
      const far = clamp01((1 - c.S / C.Z) / 0.4) * (1 - c.h); // far cards sit back in the dark
      const a = (c.fade ?? 1) * clamp01((t - c.born) / 0.04) * (c.o.alpha + (1 - c.o.alpha) * (1 - c.h)) * (1 - 0.55 * far), v = c.v;
      // no motion streaks: the film has none — a new file comes in soft (fading up as it grows)
      drawCard(c, c.x, c.y, c.size, a * (0.35 + 0.65 * (c.g ?? 1)), dpr);
    }
    // the symbol: pops up, kicks as the shower leaves it, and shrinks with the camera into the map's
    // centre card — the same symbol image (white on black, 60% of its width, a touch below the middle)
    // — which fades in round it, so the hand-over is the same picture
    const pop = opts.full ? 1 : easeOutCubic(clamp01(t / LOGO_IN)), kick = 1 + 0.08 * Math.sin(Math.PI * clamp01((t - POUR_AT) / 0.22));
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

  // ---------- the slogan scene (first visit) ----------
  // One line in the middle, the slogan's words only — "Every reference in relation": every stroke of
  // every letter draws itself at once, each from its own starting point, glowing, then the letters fill
  // dark inside their glow. It holds a beat to be read; then the line parts in the middle, the two halves
  // moving apart, and the AxiA symbol comes up in the room they leave; then the references pour out of the symbol
  // and push the line away off both sides, and the map forms.
  const ITEMS = [["Every", 0], ["reference", 0], ["in", 0], ["relation", 1]].map(([w, hi]) => ({ kind: "word", w, hi })); // 1: the brighter word
  // the whole line at once: the strokes draw (DRAW_S), the letters fill in (FILL_S), it holds to be read
  const LINE_AT = 0.3, DRAW_S = 1.8, FILL_S = 0.5, HOLD = 0.9;
  const appearAt = ITEMS.map(() => LINE_AT);
  const SPLIT_AT = LINE_AT + DRAW_S + FILL_S * 0.6 + HOLD; // then the symbol opens the line
  // The push, in chanwoolee.com's move: cubic-bezier(.6,0,.1,1) over 0.44–0.76 s, each element setting
  // off 30 ms after the one before it — here from the symbol outward, so the shove travels along the line
  const PUSH_AFTER = 0.12, PUSH_S = 0.56, CASCADE = 0.03, OUT_S = 0.76;
  // the symbol comes up only once the line has parted round it (it never sits on a letter)
  const SYM_AT = SPLIT_AT + PUSH_AFTER + PUSH_S * 0.85, SYM_S = 0.5;
  const INTRO = opts.full && ITEMS.length ? SYM_AT + SYM_S + 0.1 : 0;
  const BURST = OUT_S + 0.2;                                         // the line is shoved off as the pour begins
  const SOFT = bezier(0.22, 1, 0.36, 1);
  const SPRING_W = 22, SPRING_Z = 0.82;                               // how each element glides to its place
  const lineState = ITEMS.map(() => ({ x: 0, v: 0, init: false }));
  let lineLast = null, lastHw = null;

  function drawIntro(u, burst = 0) {
    const dpr = Math.min(1.5, window.devicePixelRatio || 1), W = canvas.clientWidth, H = canvas.clientHeight;
    if (!burst) {
      if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = W * dpr; canvas.height = H * dpr; }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = opts.bg || "#000"; ctx.fillRect(0, 0, W, H);
    }
    const dt = lineLast == null ? 0 : Math.min(1 / 30, Math.max(0, u - lineLast)); lineLast = u;
    const fs = Math.round(Math.max(15, Math.min(20, W * 0.0135))), gap = Math.round(fs * 0.32); // small: the pictures, not the words, are the show
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = `500 ${fs}px ${opts.font || "system-ui, sans-serif"}`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const wOf = (it) => ctx.measureText(it.w).width;
    // the line as it stands: the elements out so far, centred (each glides to its place on a spring)
    const shown = ITEMS.filter((_, k) => appearAt[k] <= u).length;
    const total = ITEMS.slice(0, shown).reduce((t, it) => t + wOf(it), 0) + gap * Math.max(0, shown - 1);
    let x0 = cx - total / 2;
    const physical = u >= SPLIT_AT;
    // Then the symbol opens in the middle and shoves the two halves apart, each element 30 ms after the
    // one nearer the symbol (the shove travelling outward), on the move curve; when the pour begins, they
    // are shoved again, off the screen, the same way.
    const symHalf = ((46 * 1000) / 532.7) / 2, CLEAR = symHalf + fs * 0.9; // the room each half leaves the symbol
    for (let k = 0; k < shown; k++) {
      const it = ITEMS[k], w = wOf(it), want = x0 + w / 2; x0 += w + gap;
      const s2 = lineState[k];
      if (!s2.init) { s2.x = k ? lineState[k - 1].x + wOf(ITEMS[k - 1]) / 2 + gap + w / 2 : want; s2.v = 0; s2.init = true; }
      if (!physical) for (let i = 0; i < 4; i++) { const h = dt / 4; s2.v += (SPRING_W * SPRING_W * (want - s2.x) - 2 * SPRING_Z * SPRING_W * s2.v) * h; s2.x += s2.v * h; }
      else if (s2.base == null) { s2.base = s2.x; s2.side = s2.x < cx ? -1 : 1; }
    }
    if (physical) {
      for (const side of [-1, 1]) {
        const body = [];
        for (let k = 0; k < shown; k++) if (lineState[k].side === side) body.push(k);
        body.sort((p, q) => side * (lineState[p].base - lineState[q].base)); // from the symbol outward
        // how far this half moves out: enough that its innermost word (which may reach over the
        // middle) ends CLEAR of the centre
        const inner = body.length ? side * (lineState[body[0]].base - cx) - wOf(ITEMS[body[0]]) / 2 : 0, R1 = Math.max(0, CLEAR - inner);
        let ahead = 0;
        body.forEach((k, j) => {
          const s2 = lineState[k], far = Math.abs(s2.base - cx) / (W / 2);
          s2.ahead = ahead; ahead += wOf(ITEMS[k]) + gap;
          const lead = body.length - 1 - j;                                 // moving out, the leading edge (outermost) sets off first, as on chanwoolee.com
          const open = MOVE(clamp01((u - SPLIT_AT - PUSH_AFTER - lead * CASCADE) / PUSH_S)); // outer first, so the spaces between words never close
          const off = burst ? MOVE(clamp01((burst * BURST - lead * CASCADE) / OUT_S)) : 0; // a slow start: what moves them first is the pile touching them
          // once the pour begins, nothing of the line may be inside the pile: each element is pushed
          // ahead of the pile's edge (and the ones beyond it ahead of that), so they part, never overlap
          let x = s2.base + side * (R1 * open + W * (0.3 + 0.2 * far) * off);
          if (burst) { const need = pileFront + gap + wOf(ITEMS[k]) / 2 + (s2.ahead ?? 0); if (side * (x - cx) < need) x = cx + side * need; }
          s2.x = x;
          s2.off = off;
        });
      }
    }
    const hw = 0;
    if (physical && dt > 0) lastHw = hw;
    for (let k = 0; k < shown; k++) {
      const it = ITEMS[k], s2 = lineState[k];
      // as the pour pushes them they go quickly (0.22 s), so they never sit over a card
      const age = u - appearAt[k], a = burst ? 1 - clamp01(((s2.off ?? 0) - 0.1) / 0.75) : 1; // fades as it is shoved out, on the same move
      // Each letter is painted in, not outlined: a broad brush runs along every outline of every letter at once
      // (a dash as long as any outline, slid along, each from its own starting point), kept only inside the
      // letters. Drawn off-screen, then laid down with a soft glow that fades once the letters are whole.
      const drawn = easeInOutCubic(clamp01(age / DRAW_S)), fill = SOFT(clamp01((age - DRAW_S * 0.75) / FILL_S)), L = fs * 3.5; // about the longest outline of a letter
      const light = it.hi ? "#ffffff" : "#c7c7cc";
      if (fill >= 1) { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalAlpha = a; ctx.fillStyle = light; ctx.fillText(it.w, s2.x, cy); } // whole: plain text
      else {
        // painted on a strip just the height of the line (not the whole screen), so each frame stays cheap
        const top = cy - fs * 1.5, sh = Math.ceil(fs * 3 * dpr);
        if (!paint) paint = document.createElement("canvas");
        if (paint.width !== canvas.width || paint.height !== sh) { paint.width = canvas.width; paint.height = sh; }
        const pc = paint.getContext("2d");
        pc.setTransform(1, 0, 0, 1, 0, 0); pc.globalCompositeOperation = "source-over"; pc.clearRect(0, 0, paint.width, sh);
        pc.setTransform(dpr, 0, 0, dpr, 0, -top * dpr); pc.font = ctx.font; pc.textAlign = "center"; pc.textBaseline = "middle";
        pc.strokeStyle = pc.fillStyle = light; pc.lineCap = "round";
        pc.lineWidth = fs * 0.3; pc.setLineDash([L, L]); pc.lineDashOffset = L * (1 - drawn);
        pc.strokeText(it.w, s2.x, cy);
        if (fill > 0) { pc.setLineDash([]); pc.globalAlpha = fill; pc.fillText(it.w, s2.x, cy); pc.globalAlpha = 1; } // close any gaps the brush left
        pc.globalCompositeOperation = "destination-in"; pc.fillText(it.w, s2.x, cy);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.shadowColor = `rgba(255,255,255,${(it.hi ? 0.5 : 0.35) * (1 - fill)})`; ctx.shadowBlur = fs * 1.3 * dpr;
        ctx.globalAlpha = a; ctx.drawImage(paint, 0, Math.round(top * dpr));
      }
      ctx.shadowBlur = 0; ctx.shadowColor = "transparent"; ctx.globalAlpha = 1;
    }
    if (burst) return;
    // the symbol, opening up in the middle of the line (a little spring), at the size the pour starts from
    if (u > SYM_AT) {
      // it grows into the room the line has made
      const e = MOVE(clamp01((u - SYM_AT) / SYM_S)), hh = 46 * e, ww = (hh * 1000) / 532.7;
      ctx.save();
      ctx.setTransform((dpr * ww) / 1000, 0, 0, (dpr * hh) / 532.7, dpr * (cx - ww / 2), dpr * (cy - hh / 2));
      ctx.globalAlpha = clamp01(e * 1.5); ctx.fillStyle = "#fff"; ctx.fill(SYMBOL);
      ctx.restore();
    }
  }

  const sceneT = (e) => (INTRO ? POUR_AT + (e - INTRO) : e);

  function loop() {
    const now = clock(), raw = Math.max(0, now - last), dt = Math.min(1 / 30, raw);
    last = now; el += Math.min(SPEED / 30, raw); // a frame later than 1/30 s moves the film on by 1/30 s only: it slows, never jumps
    if (landedAt == null && el < INTRO) { drawIntro(el); raf = requestAnimationFrame(loop); return; }
    const t = sceneT(el); // after the slogan scene the pour starts at once
    draw(t, dt);
    if (INTRO && landedAt == null && el < INTRO + BURST) drawIntro(el, clamp01((el - INTRO) / BURST) || 0.001); // the line is shoved off over the pour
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
    skip() { if (landedAt == null) { const t = sceneT(clock() - start); landedAt = t; opts.onLand?.(); } }, // straight to the map
    stop() { cancelAnimationFrame(raf); },
  };
}
