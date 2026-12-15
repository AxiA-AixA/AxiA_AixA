"use client";

import { useEffect, useRef, useState } from "react";

const BUSY_MS = 2000, IDLE_MS = 8000;

// A thin bar along the top of every page while the AI is analysing references, with how many are
// left. The batch is everything that was waiting since the bar appeared, so it fills up as they finish.
export default function AnalysisBar() {
  const [p, setP] = useState(null); // { waiting, peak }
  const peak = useRef(0);

  useEffect(() => {
    let timer, alive = true;
    const ask = async () => {
      let waiting = 0;
      try { waiting = (await fetch("/api/library/progress", { cache: "no-store" }).then((r) => r.json())).waiting ?? 0; } catch {}
      if (!alive) return;
      if (waiting > 0) { peak.current = Math.max(peak.current, waiting); setP({ waiting, peak: peak.current }); }
      else if (peak.current) { setP({ waiting: 0, peak: peak.current }); peak.current = 0; setTimeout(() => alive && setP(null), 1600); }
      timer = setTimeout(ask, waiting > 0 ? BUSY_MS : IDLE_MS);
    };
    ask();
    const now = () => { clearTimeout(timer); ask(); }; // adding references asks at once
    addEventListener("axia-analysing", now);
    return () => { alive = false; clearTimeout(timer); removeEventListener("axia-analysing", now); };
  }, []);

  if (!p) return null;
  const done = p.peak - p.waiting, share = p.peak ? done / p.peak : 1;
  return (
    <div className="analysis-bar" role="progressbar" aria-label="AI analysis" aria-valuemin={0} aria-valuemax={p.peak} aria-valuenow={done}>
      <span className="analysis-fill" style={{ transform: `scaleX(${Math.max(0.04, share)})` }} />
      <span className="analysis-label glass">{p.waiting ? `Analysing · ${p.waiting} left` : "All analysed"}</span>
    </div>
  );
}
