"use client";

// A short guided tour of the map for someone new, one step at a time (1/5, 2/5 …), as Figma and
// others do: each step says what to try, with a little mouse showing which button, and moves on by
// itself when you do it (or with Next). It shows once (remembered in this browser); Display settings
// → Show tips brings it back.
//   mode: "map" (3D) or "flat" (2D) — 2D has no turning step
//   done: the gesture just made ("open" | "move" | "pan" | "turn" | "zoom"), with a changing `at`
import { useEffect, useState } from "react";

const KEY = "axia-tour-done";
const STEPS = [
  { key: "open", title: "Open a reference", text: "Click any image on the map to see it up close.", mouse: "left" },
  { key: "move", title: "Move an image", text: "Drag an image to put it where you want it.", mouse: "left-drag" },
  { key: "pan", title: "Move the map", text: "Right-drag, or drag an empty spot, to slide the whole map.", mouse: "right-drag" },
  { key: "turn", title: "Turn it in 3D", text: "Hold the middle button (or Shift) and drag to turn the map.", mouse: "middle-drag", only3d: true },
  { key: "zoom", title: "Zoom in and out", text: "Scroll to zoom. Double-click to put the view back.", mouse: "wheel" },
];

export const tourSeen = () => { try { return localStorage.getItem(KEY) === "1"; } catch { return true; } };
const markSeen = () => { try { localStorage.setItem(KEY, "1"); } catch {} };

export default function Coach({ mode, done, onClose }) {
  const steps = STEPS.filter((s) => !(s.only3d && mode === "flat"));
  const [i, setI] = useState(0);
  const [tick, setTick] = useState(false); // the ✓ after you did it
  const step = steps[Math.min(i, steps.length - 1)];

  const next = () => { setTick(false); if (i + 1 >= steps.length) { markSeen(); onClose(); } else setI(i + 1); };
  const skip = () => { markSeen(); onClose(); };

  useEffect(() => { // you did what the step asks: a tick, then the next step
    if (!done || done.what !== step.key || tick) return;
    setTick(true);
    const t = setTimeout(next, 700);
    return () => clearTimeout(t);
  }, [done?.at]);
  useEffect(() => { if (i >= steps.length) setI(steps.length - 1); }, [steps.length]);

  return (
    <div className="coach glass" role="dialog" aria-label="How to use the map" aria-live="polite">
      <Mouse kind={step.mouse} />
      <div className="coach-body">
        <p className="coach-count">{i + 1}/{steps.length}</p>
        <h3>{step.title}{tick && <span className="coach-tick" aria-label="done"> ✓</span>}</h3>
        <p>{step.text}</p>
        <div className="coach-row">
          <span className="coach-dots" aria-hidden="true">{steps.map((s, k) => <i key={s.key} className={k === i ? "on" : k < i ? "past" : ""} />)}</span>
          <button type="button" className="btn quiet" onClick={skip}>Skip tour</button>
          <button type="button" className="btn primary" onClick={next}>{i + 1 >= steps.length ? "Done" : "Next"}</button>
        </div>
      </div>
    </div>
  );
}

// A small mouse with the button to use lit up, and an arrow when it's a drag.
function Mouse({ kind }) {
  const lit = "currentColor", dim = "none";
  const left = kind.startsWith("left"), right = kind.startsWith("right"), mid = kind.startsWith("middle") || kind === "wheel";
  const drag = kind.endsWith("drag");
  return (
    <svg className="coach-mouse" viewBox="0 0 64 64" width="56" height="56" aria-hidden="true">
      <g transform="translate(18 8)" stroke="currentColor" strokeWidth="1.6" fill="none">
        <path d="M14 0 C6 0 0 6 0 14 V30 C0 40 6 46 14 46 C22 46 28 40 28 30 V14 C28 6 22 0 14 0 Z" />
        <path d="M0 16 H28 M14 0 V16" />
        <path d="M1 15 V14 C1 7 6 1 13 1 V15 Z" fill={left ? lit : dim} stroke="none" opacity="0.9" />
        <path d="M15 1 C22 1 27 7 27 14 V15 H15 Z" fill={right ? lit : dim} stroke="none" opacity="0.9" />
        <rect x="11.5" y="4" width="5" height="9" rx="2.5" fill={mid ? lit : "var(--white, #0b0b0c)"} />
      </g>
      {drag && <path className="coach-arrow" d="M50 34 h10 m-4 -4 l4 4 l-4 4" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />}
      {kind === "wheel" && <path className="coach-arrow" d="M54 20 v14 m-4 -10 l4 -4 l4 4 m-8 6 l4 4 l4 -4" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );
}
