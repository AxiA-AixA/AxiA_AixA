"use client";

// The opening before the map (graph/opening.js draws it): the library's own references pour out of the
// AxiA symbol and shove each other apart, then it fades and the map shows through.
// Shown each time the map page is loaded (a refresh too) (not for people who ask for less motion), and again
// from Display settings → Play opening. Click, Esc or Skip jumps to the end, where the map shows through.
//   onLand: the film starts handing over (the map starts fading in); onEnd: the film is gone.

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { createOpening } from "./graph/opening";
import { loadThumb } from "@/lib/graph/thumbs";

const MAX = 120;        // references in the shower
const WAIT_MS = 900;    // how long to wait for images before it starts anyway

export default function Opening({ onLand, onEnd }) {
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
    const file = (u) => u?.split("/").pop();
    (async () => {
      let entries = [];
      try { const d = await fetch("/api/library").then((r) => r.json()); entries = d.items ?? []; } catch {}
      entries = entries.filter((e) => e.thumb || e.image).sort((a, b) => (b.status === "tagged") - (a.status === "tagged"));
      const items = entries.slice(0, MAX).map((e) => ({
        title: (e.title || file(e.image) || "").replace(/\.[a-z0-9]+$/i, ""), tag: e.tags?.[0] ?? "", img: null,
        srcs: [e.thumb, e.image, file(e.thumb) && `/api/img/${file(e.thumb)}?thumb=1`, file(e.image) && `/api/img/${file(e.image)}`],
      }));
      let loaded = 0;
      for (const it of items) loadThumb(it, it.srcs, () => { loaded++; });
      const t0 = performance.now(), enough = Math.min(items.length, 60) * 0.7;
      while (!gone && !skipped.current && loaded < enough && performance.now() - t0 < WAIT_MS) await new Promise((r) => setTimeout(r, 80));
      if (gone || skipped.current) return;
      if (!items.length) { onLand(); onEnd(); return; }
      const font = getComputedStyle(document.documentElement).getPropertyValue("--font").trim();
      ctl.current = createOpening(canvas, items, { font, onLand, onEnd });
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
