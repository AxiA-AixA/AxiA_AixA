// Loads images for the map a few at a time and keeps only a small, decoded, square copy of each
// (drawing hundreds of full-size images every frame is what made the map heavy).

const SIZE = 256;     // px, square: enough for the hover size on a retina screen
const AT_ONCE = 6;    // images fetched at the same time
const queue = [];
let loading = 0;

// Load the first of `srcs` that works into node.img, then call done(node).
export function loadThumb(node, srcs, done) {
  queue.push({ node, srcs: srcs.filter(Boolean), done });
  pump();
}

function pump() {
  while (loading < AT_ONCE && queue.length) {
    const job = queue.shift();
    loading++;
    tryNext(job, 0);
  }
}

function tryNext(job, i) {
  const finish = (img) => {
    loading--;
    if (img) { job.node.img = img; job.done(job.node); }
    pump();
  };
  if (i >= job.srcs.length) return finish(null);
  const img = new Image();
  img.decoding = "async";
  img.onerror = () => tryNext(job, i + 1); // e.g. an older analyser without /thumb: use the original
  img.onload = () => {
    // Keep the whole image at its own proportions (the map crops the centre square where it needs one).
    const w = img.naturalWidth, h = img.naturalHeight, f = Math.min(1, SIZE / Math.max(w, h));
    job.node.aspect = w / h;
    createImageBitmap(img, { resizeWidth: Math.max(1, Math.round(w * f)), resizeHeight: Math.max(1, Math.round(h * f)), resizeQuality: "medium" })
      .then(finish, () => finish(img)); // no resize support: keep the image itself
  };
  img.src = job.srcs[i];
}

// Width and height of an <img> or an ImageBitmap.
export const sizeOf = (img) => ({ w: img.naturalWidth || img.width, h: img.naturalHeight || img.height });
