"use client";

import { useEffect, useState } from "react";

// Any picture marked data-zoom opens here at its full size and its own proportions (thumbnails and
// grids show a small copy). Pictures inside the same [data-zoom-group] step with ← → . Esc or a
// click outside closes it. Works on every page (mounted once, in the layout).
const full = (src) => src.replace(/([?&])thumb=1(&|$)/, (m, a, b) => (b ? a : "")).replace(/[?&]$/, "");

export default function Lightbox() {
  const [box, setBox] = useState(null); // { list: [src], i }
  useEffect(() => {
    const onClick = (e) => {
      const img = e.target.closest?.("img[data-zoom]");
      if (!img) return;
      e.preventDefault(); e.stopPropagation();
      const group = img.closest("[data-zoom-group]");
      const imgs = group ? [...group.querySelectorAll("img[data-zoom]")] : [img];
      setBox({ list: imgs.map((x) => x.dataset.full || full(x.currentSrc || x.src)), i: Math.max(0, imgs.indexOf(img)) });
    };
    // A picture that fails to load (analyser off, file gone) shows as its quiet grey cell, not as a
    // broken-image icon with its alt text spilling out
    const onError = (e) => { if (e.target?.tagName === "IMG") e.target.classList.add("img-broken"); };
    const onLoad = (e) => { if (e.target?.tagName === "IMG") e.target.classList.remove("img-broken"); };
    document.addEventListener("click", onClick, true);
    document.addEventListener("error", onError, true);
    document.addEventListener("load", onLoad, true);
    return () => { document.removeEventListener("click", onClick, true); document.removeEventListener("error", onError, true); document.removeEventListener("load", onLoad, true); };
  }, []);
  useEffect(() => {
    if (!box) return;
    const onKey = (e) => {
      if (e.key === "Escape") setBox(null);
      if (e.key === "ArrowRight") setBox((b) => ({ ...b, i: (b.i + 1) % b.list.length }));
      if (e.key === "ArrowLeft") setBox((b) => ({ ...b, i: (b.i - 1 + b.list.length) % b.list.length }));
    };
    addEventListener("keydown", onKey, true);
    return () => removeEventListener("keydown", onKey, true);
  }, [box]);
  if (!box) return null;
  const many = box.list.length > 1, go = (d) => (e) => { e.stopPropagation(); setBox((b) => ({ ...b, i: (b.i + d + b.list.length) % b.list.length })); };
  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label="Image" onClick={() => setBox(null)}>
      <img src={box.list[box.i]} alt="" onClick={(e) => e.stopPropagation()} />
      {many && <button type="button" className="lb-nav prev" aria-label="Previous image" onClick={go(-1)}>←</button>}
      {many && <button type="button" className="lb-nav next" aria-label="Next image" onClick={go(1)}>→</button>}
      {many && <span className="lb-count">{box.i + 1} / {box.list.length}</span>}
      <button type="button" className="lb-close" aria-label="Close" onClick={() => setBox(null)}>×</button>
    </div>
  );
}
