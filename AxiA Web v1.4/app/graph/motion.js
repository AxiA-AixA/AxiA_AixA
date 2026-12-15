// Shared by the opening (opening.js) and the map (space.js).

// CSS-style cubic-bézier easing.
export function bezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const X = (t) => ((ax * t + bx) * t + cx) * t, Y = (t) => ((ay * t + by) * t + cy) * t, dX = (t) => (3 * ax * t + 2 * bx) * t + cx;
  return (u) => {
    if (u <= 0) return 0;
    if (u >= 1) return 1;
    let t = u;
    for (let i = 0; i < 6; i++) { const d = dX(t); if (Math.abs(d) < 1e-6) break; t -= (X(t) - u) / d; }
    return Y(Math.max(0, Math.min(1, t)));
  };
}
// A move: a slow start and a long, soft landing (as on chanwoolee.com).
export const MOVE = bezier(0.6, 0, 0.1, 1);

// Small cards are drawn from a 64 px sprite: the photo cropped square, rounded. Sprites are made off
// the main thread (createImageBitmap) as soon as a photo is known, so a thousand of them never have
// to be made — or a thousand photos resampled — in one frame. Until a sprite is ready: null.
export const SPRITE = 64, SPRITE_L = 128; // small cards / big cards (the opening's close-up)
const caches = { [SPRITE]: new WeakMap(), [SPRITE_L]: new WeakMap() }; // img -> null (being made) | canvas
export function sprite(img, SIZE = SPRITE) {
  if (!img) return null;
  const cache = caches[SIZE] ?? (caches[SIZE] = new WeakMap());
  const have = cache.get(img);
  if (have !== undefined) return have;
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  if (!(img.complete ?? true) || !w || !h) return null;
  cache.set(img, null);
  const side = Math.min(w, h), finish = (src) => {
    const c = document.createElement("canvas"); c.width = c.height = SIZE;
    const x = c.getContext("2d");
    x.beginPath(); x.roundRect(0, 0, SIZE, SIZE, SIZE * 0.08); x.clip(); // the map card's corner (2 px on 24 px)
    if (src.close) x.drawImage(src, 0, 0); else x.drawImage(src, (w - side) / 2, (h - side) / 2, side, side, 0, 0, SIZE, SIZE);
    src.close?.();
    cache.set(img, c);
  };
  if (typeof createImageBitmap === "function") {
    createImageBitmap(img, (w - side) / 2, (h - side) / 2, side, side, { resizeWidth: SIZE, resizeHeight: SIZE, resizeQuality: "medium" })
      .then(finish, () => cache.delete(img));
  } else finish(img);
  return null;
}
// Start making sprites for these photos now (they come ready a moment later).
export function prewarm(imgs, SIZE = SPRITE) { for (const img of imgs) sprite(img, SIZE); }
