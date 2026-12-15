"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AxiaSymbol } from "../Brand";
import { AboutIcon, FeedbackIcon, LibraryIcon, LogInIcon, MapIcon, ProfileIcon, ProjectsIcon, SettingsIcon } from "./icons";
import FeedbackSheet from "./FeedbackSheet";
import AnalysisBar from "./AnalysisBar";

// The app frame: one header row over the page. Always there: the AxiA symbol on its own, the three
// places and the profile picture at the far right: hover it (or tab to it) for Log in, feedback, about
// and analyser settings. Between them, the page's own tools
// (see HeadTools). The page has the whole window; a clicked image opens over it (.inspector).
// The client's brief (/brief/…) has no frame: it is their page, not the app.
export default function Shell({ children }) {
  const path = usePathname();
  if (path.startsWith("/brief/")) return <main className="bare">{children}</main>;
  return (
    <>
      <AnalysisBar />
      <Header path={path} />
      <main className="page">{children}</main>
    </>
  );
}

const PLACES = [
  { href: "/map", label: "Map", Icon: MapIcon, on: (p) => p === "/map" },
  { href: "/", label: "Projects", Icon: ProjectsIcon, on: (p) => p === "/" || p.startsWith("/project/") },
  { href: "/library", label: "Library", Icon: LibraryIcon, on: (p) => p.startsWith("/library") },
];

function Header({ path }) {
  const [feedback, setFeedback] = useState(false);

  // ⌘K / Ctrl+K puts the cursor in the page's own search (the map's tag filter, the library search).
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); document.getElementById("page-search")?.focus(); }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  return (
    <header className="app-head">
      <Link href="/map" className="head-logo" aria-label="AxiA map"><AxiaSymbol height={15.6} /></Link>
      <nav className="head-tabs glass" aria-label="AxiA">
        {PLACES.map(({ href, label, Icon, on }) => (
          <Link key={href} href={href} aria-current={on(path) ? "page" : undefined}><Icon />{label}</Link>
        ))}
      </nav>
      <div id="head-tools" className="head-tools" />
      <div className="head-menu">
        {/* Not signed in yet: a blank profile picture. Accounts aren't built yet, so Log in doesn't do anything. */}
        <button type="button" className="avatar" aria-label="Profile and menu" aria-haspopup="menu"><ProfileIcon /></button>
        <div className="pop" role="menu">
          <button type="button" className="pop-item" title="Accounts are coming"><LogInIcon />Log in</button>
          <hr className="pop-rule" />
          <button type="button" className="pop-item" onClick={() => { document.activeElement?.blur(); setFeedback(true); }}><FeedbackIcon />Feedback</button>
          <Link href="/how" className="pop-item"><AboutIcon />About AxiA</Link>
          <a href="http://localhost:8770" target="_blank" rel="noopener noreferrer" className="pop-item" title="API keys and re-analysis"><SettingsIcon />Analyser settings ↗</a>
          {process.env.NEXT_PUBLIC_GA_ID && (
            <button type="button" className="pop-item" onClick={() => { document.activeElement?.blur(); dispatchEvent(new Event("axia-consent")); }}>Cookie settings</button>
          )}
        </div>
      </div>
      {feedback && <FeedbackSheet onClose={() => setFeedback(false)} />}
    </header>
  );
}
