"use client";

// The opening before the map (graph/opening.js draws it): the map's own references pour out of the
// AxiA symbol in the middle, shove each other apart and land exactly where the map draws them; then
// the map takes over (its tags, names and lines fade in) and the opening is gone.
// Shown each time the map page is loaded (a refresh too) (not for people who ask for less motion), and again
// from Display settings → Play opening. Click, Esc or Skip jumps to the end.
//   targets(): where the map will draw each node (window px), from the map itself
//   onLand: the cards are in place, the map takes over; onEnd: the opening is gone.

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { createOpening } from "./graph/opening";

const WAIT_MS = 1200;   // how long to wait for the map and its images before it starts anyway

export default function Opening({ targets, onLand, onEnd, full = false }) {
  const canvasRef = useRef(null), ctl = useRef(null), skipped = useRef(false);
  // Skip before the film has started (still loading images): go straight to the map.
  const skip = () => { if (ctl.current) ctl.current.skip(); else if (!skipped.current) { skipped.current = true; onLand(); onEnd(); } };
  useEffect(() => {
    const canvas = canvasRef.current;
    { // black until it starts, so the map doesn't show first
      const dpr = devicePixelRatio || 1; canvas.width = canvas.clientWidth * dpr; canvas.height = canvas.clientHeight * dpr;
      const x = canvas.getContext("2d"); x.fillStyle = "#000"; x.fillRect(0, 0, canvas.width, canvas.height);
    }
    let gone = false;
    (async () => {
      // wait for the map's layout and most of its images
      const t0 = performance.now();
      let T = null;
      while (!gone && !skipped.current && performance.now() - t0 < WAIT_MS) {
        T = targets();
        const refs = T?.filter((o) => o.kind === "ref") ?? [];
        if (refs.length && refs.filter((o) => o.n.img).length >= refs.length * 0.7) break;
        await new Promise((r) => setTimeout(r, 80));
      }
      T = targets();
      // decode the photos before the first frame, so no frame of the film stops to decode one
      const imgs = (T ?? []).map((o) => o.n?.img).filter(Boolean);
      await Promise.race([Promise.all(imgs.map((i) => (i.decode ? i.decode().catch(() => {}) : null))), new Promise((r) => setTimeout(r, 600))]);
      if (gone || skipped.current) return;
      if (!T || !T.some((o) => o.kind === "ref")) { onLand(); onEnd(); return; }
      const css = getComputedStyle(document.documentElement);
      ctl.current = createOpening(canvas, T, {
        bg: getComputedStyle(document.body).backgroundColor || "#000", grey: css.getPropertyValue("--grey").trim() || "#1c1c1f", onLand, onEnd,
        full, font: getComputedStyle(document.body).fontFamily,
      });
    })();
    const onKey = (e) => { if (e.key === "Escape" || e.key === " ") { e.preventDefault(); skip(); } };
    addEventListener("keydown", onKey);
    return () => { gone = true; ctl.current?.stop(); removeEventListener("keydown", onKey); };
  }, []);

  return createPortal(
    <div onClick={skip} role="img" aria-label="AxiA opening"
      style={{ position: "fixed", inset: 0, zIndex: 1000, cursor: "pointer" }}>
      <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block" }} />
      <button type="button" className="btn" onClick={(e) => { e.stopPropagation(); skip(); }}
        style={{ position: "absolute", right: 24, bottom: 24, color: "#3a3c42", background: "rgba(255,255,255,0.4)", backdropFilter: "blur(12px)", border: 0 }}>
        Skip
      </button>
    </div>,
    document.body,
  );
}
