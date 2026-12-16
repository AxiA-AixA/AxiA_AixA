"use client";

// The reference map, seen through a lens: Default (the AxiA symbol image, public/brand/AxiA_Symbol_500.png)
// or a project. The lens sits in the centre, its tags in a ring around it, and the references with
// those tags (as if they were filters) linked to them. Clicking a tag shows its references in the grid.
// The map takes the whole window; its tools sit in the header row, a clicked reference opens large on
// the right, over the map. This file holds the React side: what is shown (filters, map or grid) and panels.
// The rest lives in small modules:
//   lib/graph/terms.js   grouping, search terms, suggestions (pure)
//   lib/graph/thumbs.js  image loading into small decoded thumbnails
//   lib/graph/layout.js  the force layout that spreads the map into an even disc (used by space.js)
//   app/graph/space.js   the map as a space, seen in 3D or flattened to 2D
//   app/Opening.js       the opening film before the map (app/graph/opening.js draws it)

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { KIND, countTerms, passes, suggest, termsOf } from "@/lib/graph/terms";
import { lensTags } from "@/lib/spec";
import { AXES, AXES_DEFAULT } from "@/lib/graph/axes";
import { loadThumb } from "@/lib/graph/thumbs";
import { fetchLibrary } from "@/lib/client/library";
import { createSpace } from "./graph/space";
import Opening from "./Opening";
import Coach, { tourSeen } from "./Coach";
import RefGrid from "./shared/RefGrid";
import { changeTags } from "./shared/tags";
import { ChevronIcon, GridIcon, MapIcon, SettingsIcon, SpaceIcon } from "./shell/icons";
import RefDetail from "./shared/RefDetail";
import HeadTools from "./shell/HeadTools";

// Display settings (the sliders under Display).
const TUNING = [
  { key: "dot", label: "Image size", min: 6, max: 40, step: 1, value: 24 },
  { key: "hover", label: "Hover size (px)", min: 20, max: 200, step: 2, value: 72 },
  { key: "corner", label: "Corner radius (px)", min: 0, max: 30, step: 1, value: 2 }, // 2: the same corner as the rest of the UI (--r)
];
// 3D axes: which qualities the three directions of the 3D map mean (lib/graph/axes.js)
const DEFAULTS = { ...Object.fromEntries(TUNING.map((t) => [t.key, t.value])), axes: AXES_DEFAULT };
// The symbol image's library id (sha1 of public/brand/AxiA_Symbol_500.png). Its tags make the ring.
const SYMBOL_ID = "95fc3d268585a41a";
// The symbol's library entry: by that id, or (when this copy of the image file differs) the one AxiA added itself.
const findSymbol = (byId) => byId.get(SYMBOL_ID) ?? [...byId.values()].find((n) => n.entry?.title === "AxiA symbol");
const GRID_MAX = 300; // grid cards at most (the closest first)
const ENOUGH = 10;     // references a lens should show; fewer: ask for one tag fewer
const POLL_MS = 5000;    // library refresh, so new analysis results move in live
const ALWAYS_FULL = true; // while the opening is being reviewed: the full film (with the slogan) every time. Set false to show it on the first visit only.
const SEEN_OPENING = "axia-opening-seen"; // set once the full opening (with the slogan) has played here
const STORE = "axia-tuning-3d-2"; // new name: the old settings (rounder corners) don't carry over
const FILTERS = "axia-map-view"; // searched terms + map/grid, kept for this browser tab
// The opening film plays once per browser tab (not again when you come back to the map from another
// page). While its motion is being reviewed it also plays on every refresh (EVERY_LOAD).
const EVERY_LOAD = true; // set false when the motion is settled: then a refresh doesn't play it again
const OPENING_TAB = "axia-opening-tab";
let openingPlayed = false;
const OPENING_EXTRA = 300; // library pictures that pour out with the map's own (the newest first), then gather back into the symbol
// The view: what each mode is called and drawn as
const MODES = [
  { key: "map", label: "3D", Icon: SpaceIcon, title: "The map in space: drag to turn, scroll to zoom" },
  { key: "flat", label: "2D", Icon: MapIcon, title: "The same map, flat: drag to move, scroll to zoom" },
  { key: "grid", label: "Grid", Icon: GridIcon, title: "The references as a grid" },
];

// The map state lives outside React (it changes every frame) and is kept while visiting other
// pages, so coming back shows the same layout. Reset on reload.
let kept = null;
const freshState = () => ({
  nodes: [], byId: new Map(), tagHubs: new Map(), etag: null,
  cam: { x: 0, y: 0, k: 1 }, shownK: 1, heat: 0, mouse: null, hover: null, dragged: null, userCam: false, dirty: true,
});
const readJSON = (store, key) => { try { return JSON.parse(store.getItem(key) ?? "null"); } catch { return null; } };

// lens: a project id (/map?lens=…) to see the map through that project; none: the AxiA symbol.

export default function Graph({ lens }) {
  const router = useRouter();
  const canvasRef = useRef(null);
  const g = useRef(kept ?? freshState());
  const [count, setCount] = useState(0);         // references in the library
  const [online, setOnline] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [tune, setTune] = useState(DEFAULTS);
  const [panelOpen, setPanelOpen] = useState(false); // the Display settings, opened with ⚙
  const [modeOpen, setModeOpen] = useState(false);   // the view picker, spread out to choose
  // What is shown: sel = searched terms; mode = "map" (3D), "flat" (2D) or "grid".
  const [view, setView] = useState({ sel: [], mode: "flat" }); // opens in 2D
  const [shownEntries, setShownEntries] = useState([]); // for the grid view
  const [terms, setTerms] = useState([]);        // [[term, count]] among shown images
  const [hits, setHits] = useState(0);
  const [query, setQuery] = useState("");
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [detail, setDetail] = useState(null);    // clicked image, shown in the side panel
  const [lensInfo, setLensInfo] = useState({ name: "AxiA", tags: [], need: 0 });
  const [lensOpen, setLensOpen] = useState(false); // the "Viewing" list
  const [recent, setRecent] = useState([]);        // recent projects, for that list
  const dockRef = useRef(null);
  const spaceRef = useRef(null);                 // the 3D view (graph/space.js)
  const [opening, setOpening] = useState(false);  // the opening film is playing: false | "full" (with the slogan) | "short"
  const [tour, setTour] = useState(false);        // the step-by-step tour for someone new (Coach.js)
  const [gesture, setGesture] = useState(null);   // the last thing done on the map, for the tour: { what, at }
  const gestureRef = useRef(() => {}); gestureRef.current = (what) => setGesture({ what, at: performance.now() });
  const projRef = useRef(null);                  // the lens project ({ name, word, refs, edits }), or null
  const tagsRef = useRef([]);                    // the ring's tags now (see rebuild)

  // The canvas loop reads these without re-subscribing.
  const viewRef = useRef(view); viewRef.current = view;
  const tuneRef = useRef(tune); tuneRef.current = tune;
  const detailRef = useRef(detail); detailRef.current = detail;
  g.current.dirty = true; // any re-render (settings, filters, panels) redraws once
  g.current.view3d = view.mode !== "grid"; // the space (3D or 2D) takes the canvas's mouse

  // ---------- what is shown ----------
  // Recompute the shown nodes and their links; `heat` lets the layout move again.
  // The lens is what the map is seen through: the AxiA symbol reference and its tags, or a project
  // (in the centre, linked to its tags: the client's words and the spec's points that are on).
  function rebuild(heat = 1, v = viewRef.current) {
    const s = g.current;
    const proj = projRef.current;
    const sym = findSymbol(s.byId);
    const projRefs = proj ? proj.refs.map((id) => s.byId.get(id)).filter(Boolean) : [];
    // Which tags make the ring:
    //   a project: its tags (client's words and spec points), which you can take out or add to (view.lensTags);
    //   Default, searching: only the searched tags, over the whole library, no centre;
    //   Default: the AxiA symbol's tags around the symbol (not tagged yet: only its colour, no ring).
    const searching = !proj && v.sel.length > 0;
    const tags = proj ? v.lensTags ?? lensTags(proj, projRefs.map((n) => n.entry))
      : searching ? v.sel : sym?.entry.status === "tagged" ? sym.entry.tags : [];
    tagsRef.current = tags;
    const centre = proj ? (s.projNode ??= { hub: true, center: true }) : searching ? null : sym;
    if (centre) thumb(proj ? projRefs[0] ?? centre : sym); // first in the image queue
    const hubs = tags.map((t) => {
      if (!s.tagHubs.has(t)) s.tagHubs.set(t, { id: t, hub: true, vx: 0, vy: 0, pinned: true });
      return Object.assign(s.tagHubs.get(t), { kids: [] });
    });
    // Searching (Default): every reference with all the searched terms. Otherwise the references with
    // every one of the ring's tags; fewer than ENOUGH: one tag fewer at a time (a project's tags rarely
    // all meet in one image). A searched term in a project narrows that further (passes).
    const has = (n) => { const t = new Set(termsOf(n.entry).map((x) => x.toLowerCase())); return hubs.filter((h) => t.has(h.id.toLowerCase())); };
    const cand = [];
    for (const n of s.byId.values()) {
      if (n === centre || !passes(n.entry, v.sel)) continue;
      n.parents = has(n);
      if (n.parents.length) cand.push(n);
    }
    let need = hubs.length;
    if (searching) need = 1; // passes() already asked for every searched term
    else while (need > 1 && cand.filter((n) => n.parents.length >= need).length < ENOUGH) need--;
    const shown = hubs.length ? cand.filter((n) => n.parents.length >= need) : [];
    shown.sort((a, b) => b.parents.length - a.parents.length);
    for (const n of shown) { for (const h of n.parents) h.kids.push(n); thumb(n); }
    // The tags stay in an even ring around the centre, first one at the top, the ring as wide as the
    // cloud of references gets (drag a tag to move it until the next change).
    const R = Math.max(300, 60 * Math.sqrt(shown.length));
    hubs.forEach((h, i) => {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / hubs.length;
      Object.assign(h, { x: R * Math.cos(a), y: R * Math.sin(a) });
    });
    if (sym) sym.pinned = false; // a reference like any other, unless it is the centre
    if (centre) { // the centre stays put, a line to each of its tags
      Object.assign(centre, { parents: hubs, x: 0, y: 0, vx: 0, vy: 0, pinned: true });
      if (proj) Object.assign(centre, { id: proj.name, kids: projRefs });
    }
    s.nodes = [...shown, ...hubs, ...(centre ? [centre] : [])];
    s.centre = centre;
    s.userCam = false;
    s.dirty = true;
    s.heat = Math.max(s.heat, heat);
    setLensInfo({ name: proj ? proj.name : "AxiA", tags, need });
    // Grid: the same references, the ones with most of the tags first.
    const pool = shown.map((n) => n.entry);
    // Suggestions are tags only (no sites or types): from the whole library until something is searched,
    // then from what that found (so each pick narrows the result).
    const from = searching ? pool : [...s.byId.values()].map((n) => n.entry);
    setTerms(countTerms(from, [...v.sel, ...(proj ? tags : [])]).filter(([t]) => !KIND.has(t)));
    setHits(pool.length);
    setShownEntries(pool.slice(0, GRID_MAX));
  }
  // Load a node's thumbnail once.
  function thumb(n) {
    if (n.loading) return;
    n.loading = true;
    // Straight from the analyser (fast); if this browser can't reach it (another device, a sandboxed
    // browser), the same image through this server.
    const file = (u) => u?.split("/").pop();
    if (n.entry) loadThumb(n, [n.entry.thumb, n.entry.image, file(n.entry.thumb) && `/api/img/${file(n.entry.thumb)}?thumb=1`, file(n.entry.image) && `/api/img/${file(n.entry.image)}`],
      () => { g.current.dirty = true; });
  }
  // A tag shows its references in the grid; a project in the centre opens the project.
  const openTag = (hub) => (hub.center ? router.push(`/project/${projRef.current.id}`)
    : changeView(viewRef.current.sel.includes(hub.id) ? { mode: "grid" } : { sel: [hub.id], mode: "grid" }));

  function changeView(patch) {
    const v = { ...viewRef.current, ...patch };
    viewRef.current = v;
    setView(v);
    try { sessionStorage.setItem(FILTERS, JSON.stringify(v)); } catch {}
    rebuild(1, v);
  }
  const setSelected = (sel) => changeView({ sel });
  // In a project, searching adds to its tags; × on a chip takes one out; Reset brings back the project's own.
  const setLensTags = (lensTags) => changeView({ lensTags });
  const addTerm = (t) => {
    if (t && projRef.current) {
      if (!tagsRef.current.includes(t)) setLensTags([...tagsRef.current, t]);
      setQuery(""); setActive(0); setSuggestOpen(false);
      return;
    }
    if (!t || viewRef.current.sel.includes(t)) return;
    setSelected([...viewRef.current.sel, t]);
    setQuery(""); setActive(0); setSuggestOpen(false);
  };
  const toggleTerm = (t) => (view.sel.includes(t) ? setSelected(view.sel.filter((x) => x !== t)) : addTerm(t));

  // ---------- library ----------
  // New entries get a node; known ones pick up new analysis results. Then work out which are shown.
  function merge(items) {
    const s = g.current;
    let changed = false;
    for (const e of items) {
      const n = s.byId.get(e.id);
      if (!n) {
        s.byId.set(e.id, { id: e.id, hub: false, entry: e });
        changed = true;
      } else {
        if (n.entry.tags.join() !== e.tags.join() || n.entry.status !== e.status) changed = true;
        n.entry = e;
        if (detailRef.current?.id === e.id) setDetail(e); // keep the open panel current
      }
    }
    if (changed) rebuild(0.6);
    setCount(s.byId.size);
  }

  useEffect(() => {
    const s = g.current;
    // Settings are remembered per browser; the view per tab.
    setTune({ ...DEFAULTS, ...readJSON(localStorage, STORE) });
    const saved = readJSON(sessionStorage, FILTERS);
    if (saved && Array.isArray(saved.sel)) { viewRef.current = { ...viewRef.current, sel: saved.sel, mode: ["grid", "flat", "map"].includes(saved.mode) ? saved.mode : "flat" }; setView(viewRef.current); }
    // The opening film: once per tab (EVERY_LOAD: every page load), not for people who ask for less motion.
    let seenInTab = false; try { seenInTab = !EVERY_LOAD && !!sessionStorage.getItem(OPENING_TAB); } catch {}
    if (!openingPlayed && !seenInTab && !matchMedia("(prefers-reduced-motion: reduce)").matches) startOpening();
    else showHint();

    if (s.byId.size) { // back from another page: the kept layout as it was
      const userCam = s.userCam;
      Object.assign(s, { mouse: null, hover: null, dragged: null });
      rebuild(0);
      s.userCam = userCam;
      setZoom(s.cam.k); setCount(s.byId.size);
    }
    const load = () => fetchLibrary(s.etag)
      .then((d) => { if (d) { s.loaded = true; s.etag = d.etag; setOnline(d.online); merge(d.items); } })
      .catch(() => setOnline(false));
    loadRef.current = () => { s.etag = null; load(); };
    load();
    const t = setInterval(load, POLL_MS);
    return () => { clearInterval(t); kept = s; };
  }, []);

  useEffect(() => {
    fetch("/api/projects").then((r) => r.json())
      .then((list) => setRecent([...list].sort((a, b) => b.updated.localeCompare(a.updated)).slice(0, 8)))
      .catch(() => {});
  }, []);

  // The lens project: read it whenever the lens changes (the sidebar's "Viewing" list sets ?lens=).
  useEffect(() => {
    let gone = false;
    const show = (p) => {
      if (gone) return;
      projRef.current = p;
      const v = { ...viewRef.current, sel: [], lensTags: null }; // a new lens starts from its own tags
      viewRef.current = v; setView(v);
      rebuild(1, v);
    };
    if (!lens) show(null);
    else fetch(`/api/projects/${lens}`).then((r) => (r.ok ? r.json() : null)).then(show).catch(() => show(null));
    return () => { gone = true; };
  }, [lens]);

  function setParam(key, value) {
    const next = { ...tune, [key]: value };
    setTune(next);
    try { localStorage.setItem(STORE, JSON.stringify(next)); } catch {}
  }
  function resetLayout() {
    setTune(DEFAULTS);
    try { localStorage.removeItem(STORE); } catch {}
    tuneRef.current = DEFAULTS;
    spaceRef.current?.reset();
  }

  const openDetail = (e) => setDetail(e);
  const closeDetail = () => setDetail(null);

  // ---------- opening film ----------
  // The map is laid out underneath but waits (s.holdIntro); as the film hands over, it fades in.
  // The first visit (per browser) gets the full film, with the slogan; after that just the pour.
  // Display → Play opening always plays it full.
  function startOpening(full) {
    if (ALWAYS_FULL) full = true;
    if (full === undefined) { try { full = !localStorage.getItem(SEEN_OPENING); localStorage.setItem(SEEN_OPENING, "1"); } catch { full = false; } }
    g.current.holdIntro = true;
    if (viewRef.current.mode === "grid") { viewRef.current = { ...viewRef.current, mode: "flat" }; setView(viewRef.current); }
    setOpening(full ? "full" : "short");
  }
  const openingLand = () => { g.current.holdIntro = false; spaceRef.current?.handover(); };
  // where the map will draw everything, in window px: the opening lands its cards there
  // (null until the library has loaded, so the opening waits for it rather than playing empty)
  // With them, the newest pictures in the library that aren't on the map ("extra"): they pour out too
  // and gather back into the symbol, so the opening shows the whole archive, not only this view.
  const openingTargets = () => {
    const s = g.current, T = spaceRef.current?.targets(), cv = canvasRef.current;
    if (!s.loaded || !T || !cv) return null;
    const r = cv.getBoundingClientRect();
    const out = T.map((o) => ({ ...o, x: o.x + r.left, y: o.y + r.top }));
    if (!s.extra) {
      const on = new Set(s.nodes);
      s.extra = [...s.byId.values()].filter((n) => !on.has(n) && n.entry?.thumb)
        .sort((a, b) => (b.entry.added ?? "").localeCompare(a.entry.added ?? "")).slice(0, OPENING_EXTRA);
      s.extra.forEach(thumb);
    }
    const ref = out.find((o) => o.kind === "ref");
    const size = ref?.size ?? tuneRef.current.dot, corner = Math.min(tuneRef.current.corner, size * 0.15);
    for (const n of s.extra) out.push({ n, kind: "extra", x: 0, y: 0, size, corner, alpha: 0 });
    return out;
  };
  const openingEnd = () => {
    openingPlayed = true; g.current.holdIntro = false; setOpening(false); showHint();
    try { sessionStorage.setItem(OPENING_TAB, "1"); } catch {}
  };

  // Someone new gets the tour once the map is up (once per browser; Display settings brings it back).
  function showHint() { if (!tourSeen()) setTour(true); }
  const openRef = useRef(openDetail); openRef.current = openDetail;
  const tagRef = useRef(openTag); tagRef.current = openTag;
  const loadRef = useRef(() => {});
  // The default lens needs the AxiA symbol image in the library: add it by itself (once) when it's missing.
  const [symbolAdd, setSymbolAdd] = useState("idle"); // idle | adding | done | failed
  const [symbolError, setSymbolError] = useState("");
  async function addSymbol() {
    setSymbolAdd("adding");
    try {
      const res = await fetch("/api/library/symbol", { method: "POST" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error ?? "the analyser didn’t answer");
      setSymbolAdd("done");
      loadRef.current();
    } catch (e) { setSymbolError(e.message); setSymbolAdd("failed"); }
  }
  // Grid view: hand-made tags can be added and removed on each card.
  async function tagEntry(e, change) {
    try { await changeTags([e.id], change); } catch {}
    loadRef.current();
  }
  const closeRef = useRef(closeDetail); closeRef.current = closeDetail;

  useEffect(() => { spaceRef.current?.setFlat(view.mode === "flat"); }, [view.mode]);
  // The view picker folds back on a click anywhere else, or Esc
  const modeRef = useRef(null);
  useEffect(() => {
    if (!modeOpen) return;
    const away = (e) => { if (!modeRef.current?.contains(e.target)) setModeOpen(false); };
    const esc = (e) => { if (e.key === "Escape") setModeOpen(false); };
    addEventListener("pointerdown", away); addEventListener("keydown", esc);
    return () => { removeEventListener("pointerdown", away); removeEventListener("keydown", esc); };
  }, [modeOpen]);

  // ---------- canvas loop: the map is drawn as a space, 3D or 2D (graph/space.js) ----------
  useEffect(() => {
    const canvas = canvasRef.current, s = g.current;
    const css = getComputedStyle(document.documentElement), colors = {};
    const color = (v) => (colors[v] ??= css.getPropertyValue(v).trim());
    // What covers the map: the header row on top, the dock (and the chosen tags) at the bottom.
    const covered = () => ({
      top: document.querySelector(".app-head")?.getBoundingClientRect().bottom ?? 0,
      bottom: dockRef.current ? canvas.clientHeight - dockRef.current.getBoundingClientRect().top : 0,
    });
    const space = createSpace(canvas, s, {
      color, tune: () => tuneRef.current, covered,
      picked: () => (detailRef.current && s.byId.get(detailRef.current.id)) || null,
      onOpen: (e) => { openRef.current(e); gestureRef.current("open"); }, onHub: (h) => tagRef.current(h), onEmpty: () => closeRef.current(),
      onGesture: (what) => gestureRef.current(what),
    });
    spaceRef.current = space;
    space.setFlat(viewRef.current.mode === "flat");

    let raf;
    const frame = () => {
      if (viewRef.current.mode === "grid") space.sleep(); // the map is hidden; it plays its entrance again on return
      else space.frame();
      raf = requestAnimationFrame(frame);
    };
    frame();

    const onKey = (e) => { if (e.key === "Escape") closeRef.current(); };
    addEventListener("keydown", onKey);
    return () => { cancelAnimationFrame(raf); space.detach(); removeEventListener("keydown", onKey); };
  }, []);

  // ---------- panels ----------
  const suggestions = suggest(terms, query);
  const openSuggest = () => { setSuggestOpen(true); setLensOpen(false); }; // the two lists open into the same place: one at a time
  const showSuggest = suggestOpen && suggestions.length > 0;
  const q = query.trim().toLowerCase();
  function onSearchKey(e) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setSuggestOpen(true);
      const d = e.key === "ArrowDown" ? 1 : -1;
      setActive((a) => (a + d + suggestions.length) % Math.max(1, suggestions.length));
    } else if (e.key === "Escape") {
      e.stopPropagation(); // close the list, not the detail panel
      setSuggestOpen(false);
    } else if (e.key === "Backspace" && !query && projRef.current && !view.sel.length && lensInfo.tags.length) {
      setLensTags(lensInfo.tags.slice(0, -1));
    } else if (e.key === "Backspace" && !query && view.sel.length) {
      setSelected(view.sel.slice(0, -1)); // like a token field
    }
  }

  const symbol = findSymbol(g.current.byId)?.entry;
  const symbolMissing = !lens && count > 0 && !symbol && online;
  useEffect(() => { if (symbolMissing && symbolAdd === "idle") addSymbol(); }, [symbolMissing, symbolAdd]);
  // In the library but not tagged by the AI yet: waiting for it, or it couldn't (e.g. no API key).
  // (Its colour alone can show up as a tag before then, so this goes by status, not by tags.)
  const symbolUntagged = !lens && online && symbol && symbol.status !== "tagged";
  const symbolStuck = symbolUntagged && (symbol.status === "failed" || symbol.status === "new");
  async function retagSymbol() {
    setSymbolAdd("adding");
    try {
      const res = await fetch("/api/library/retag", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids: [symbol.id] }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error ?? "the analyser didn’t answer");
      setSymbolAdd("done");
      loadRef.current();
    } catch (e) { setSymbolError(e.message); setSymbolAdd("failed"); }
  }
  const countLine = !online ? "AI analyser is off — open axia-prototype/Axia-실행-Mac.command"
    : view.sel.length ? `${hits} of ${count} references`
    : !lensInfo.tags.length ? `${lensInfo.name} has no tags yet`
    : lensInfo.need === lensInfo.tags.length ? `${hits} references have all ${lensInfo.tags.length} of these tags`
    : `${hits} references have ${lensInfo.need} or more of these ${lensInfo.tags.length} tags`;
  const project = projRef.current;

  return (
    <div className="stage">
      <canvas ref={canvasRef} className="graph" style={view.mode === "grid" ? { display: "none" } : undefined} />
      {view.mode === "grid" && (
        <div className="map-grid">
          <RefGrid items={shownEntries} onOpen={openDetail} onTags={tagEntry} terms={terms}
            empty="No references match. Remove a filter to see more." />
        </div>
      )}

      {/* In the header row: map or grid, display settings */}
      <HeadTools>
        <span className="head-spacer" />
        {/* The view: only the chosen one's pictogram; click it and the three spread out to choose from */}
        <div className={`mode-pick${modeOpen ? " open" : ""}`} role="group" aria-label="View" ref={modeRef}>
          {MODES.map(({ key, label, Icon, title }) => {
            const on = view.mode === key;
            return (
              <button key={key} type="button" aria-pressed={on} aria-expanded={on ? modeOpen : undefined}
                tabIndex={modeOpen || on ? 0 : -1} title={modeOpen ? title : `View: ${label}`}
                onClick={() => { if (!modeOpen) { setModeOpen(true); setPanelOpen(false); return; } if (!on) changeView({ mode: key }); setModeOpen(false); }}>
                <Icon /><span>{label}</span>
              </button>
            );
          })}
        </div>
        <div className="tune-pick">
          <button type="button" className="tool icon" aria-label="Display settings" title="Display settings" aria-pressed={panelOpen}
            onClick={() => { setPanelOpen(!panelOpen); setModeOpen(false); }}><SettingsIcon /></button>
          {panelOpen && (
            <section className="tuning pop" aria-label="Display settings">
              <h2>Display</h2>
              {TUNING.map((p) => (
                <label key={p.key}>
                  <span>{p.label}</span>
                  <output>{tune[p.key]}</output>
                  <input type="range" min={p.min} max={p.max} step={p.step} value={tune[p.key]}
                    style={{ "--p": `${((tune[p.key] - p.min) / (p.max - p.min)) * 100}%` }}
                    onChange={(e) => setParam(p.key, Number(e.target.value))} />
                </label>
              ))}
              <div className="tuning-axes">
                <span>3D axes</span>
                {[["x", "Across"], ["y", "Up"], ["z", "Depth"]].map(([k, name]) => (
                  <label key={k}>
                    <span>{name}</span>
                    <select value={(tune.axes ?? AXES_DEFAULT)[k]} aria-label={`3D axis: ${name}`}
                      onChange={(e) => { setParam("axes", { ...AXES_DEFAULT, ...tune.axes, [k]: e.target.value }); if (viewRef.current.mode !== "map") changeView({ mode: "map" }); }}>
                      {AXES.map((a) => <option key={a.key} value={a.key}>{a.label}</option>)}
                    </select>
                  </label>
                ))}
              </div>
              <div className="tuning-actions">
                <button type="button" className="btn" onClick={() => spaceRef.current?.reset()}>Reset view</button>
                <button type="button" className="btn" title="Display settings back to their defaults" onClick={resetLayout}>Reset</button>
                <button type="button" className="btn" onClick={() => { setPanelOpen(false); startOpening(true); }}>Play opening</button>
                <button type="button" className="btn" onClick={() => { setPanelOpen(false); setTour(true); }}>Show tips</button>
              </div>
            </section>
          )}
        </div>
      </HeadTools>

      {/* Bottom centre, over the map: what it's seen through and the tag filter; the chosen tags above */}
      <div className="map-dock" ref={dockRef}>
        {(project || view.sel.length > 0) && <p className="dock-count">{countLine}</p>}
        {(project || view.sel.length > 0) && (
          <div className="tag-chips">
            {project && lensInfo.tags.map((t) => (
              <button key={`p-${t}`} type="button" className="chip on" aria-label={`Take ${t} out of ${project.name}'s tags`} title="Take out"
                onClick={() => setLensTags(lensInfo.tags.filter((x) => x !== t))}>{t}<span className="chip-x" aria-hidden="true">×</span></button>
            ))}
            {project && view.lensTags && <button type="button" className="btn" onClick={() => setLensTags(null)}>Reset to {project.name}’s tags</button>}
            {project && view.sel.length > 0 && <span className="muted">Filter:</span>}
            {view.sel.map((t) => (
              <button key={t} type="button" className="chip on" aria-label={`Remove ${t} filter`} title="Remove"
                onClick={() => setSelected(view.sel.filter((x) => x !== t))}>{t}<span className="chip-x" aria-hidden="true">×</span></button>
            ))}
            {view.sel.length > 1 && <button type="button" className="btn" onClick={() => setSelected([])}>Clear all</button>}
          </div>
        )}
        <div className="dock-bar glass">
          <details className="lens-pick" open={lensOpen} onToggle={(e) => { const o = e.currentTarget.open; setLensOpen(o); if (o) setSuggestOpen(false); }}>
            <summary className="tool" title="What the map is seen through"><span className="muted">Viewing</span> {project?.name ?? "AxiA"}<ChevronIcon /></summary>
            <div className="pop">
              <Link href="/map" className="pop-item" aria-current={!lens ? "true" : undefined} onClick={() => setLensOpen(false)}>AxiA <span className="muted">Default</span></Link>{/* later: the project someone sets as their default carries "Default" */}
              {recent.length > 0 && <p className="pop-label">Recent projects</p>}
              {recent.map((p) => (
                <div key={p.id} className="pop-row">
                  <Link href={`/map?lens=${p.id}`} className="pop-item" aria-current={lens === p.id ? "true" : undefined} onClick={() => setLensOpen(false)}>{p.name}</Link>
                  <Link href={`/project/${p.id}`} className="pop-open" title={`Open ${p.name}`}>Open ↗</Link>
                </div>
              ))}
            </div>
          </details>
          <form className="tool-search" onSubmit={(e) => { e.preventDefault(); if (showSuggest) addTerm(suggestions[active]?.[0]); }} role="search">
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
              <circle cx="7" cy="7" r="5" /><path d="M11 11l3.5 3.5" />
            </svg>
            <input id="page-search" value={query} placeholder={project ? "Add a tag" : view.sel.length ? "Add another tag" : "Search tags"}
              aria-label="Filter by tag" role="combobox" aria-autocomplete="list" aria-expanded={showSuggest}
              aria-controls="tag-suggest" aria-activedescendant={showSuggest ? `tag-suggest-${active}` : undefined}
              onChange={(e) => { setQuery(e.target.value); setActive(0); openSuggest(); }}
              onFocus={openSuggest} onClick={openSuggest}
              onBlur={() => setSuggestOpen(false)} onKeyDown={onSearchKey} />
            <span className="keys" aria-hidden="true"><kbd>⌘</kbd><kbd>K</kbd></span>
            {showSuggest && (
              <ul id="tag-suggest" className="suggest" role="listbox" aria-label="Tag suggestions">
                <li className="suggest-head" role="presentation">{q ? "Tags" : view.sel.length ? "Related tags" : "Popular tags"}</li>
                {suggestions.map(([t, n], i) => {
                  const at = q ? t.toLowerCase().indexOf(q) : -1;
                  return (
                    <li key={t} id={`tag-suggest-${i}`} role="option" aria-selected={i === active}
                      onMouseEnter={() => setActive(i)} onMouseDown={(e) => { e.preventDefault(); addTerm(t); }}>
                      <span>{at < 0 ? t : <>{t.slice(0, at)}<mark>{t.slice(at, at + q.length)}</mark>{t.slice(at + q.length)}</>}</span>
                      <span className="suggest-count">{KIND.get(t) && <em>{KIND.get(t)} · </em>}{n}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </form>
        </div>
      </div>

      {/* The clicked reference, large, over the map (only while one is open) */}
      {detail && (
        <aside className="inspector" aria-label="Selected reference">
          <RefDetail entry={detail} onClose={closeDetail} isOn={(t) => view.sel.includes(t)} onTag={toggleTerm} />
        </aside>
      )}

      {opening && <Opening targets={openingTargets} onLand={openingLand} onEnd={openingEnd} full={opening === "full"} />}
      {tour && !opening && view.mode !== "grid" && <Coach mode={view.mode} done={gesture} onClose={() => setTour(false)} />}

      {symbolMissing && symbolAdd !== "adding" && (
        <div className="empty">
          <h1>The AxiA symbol isn’t in the library</h1>
          <p>{symbolAdd === "failed" ? `AxiA couldn’t add it: ${symbolError}` : "The map shows the AxiA symbol’s tags."}</p>
          <button className="btn primary" onClick={addSymbol}>Add the AxiA symbol</button>
        </div>
      )}
      {symbolMissing && symbolAdd === "adding" && (
        <div className="empty"><h1>Adding the AxiA symbol…</h1><p>The map appears once the AI has tagged it.</p></div>
      )}
      {symbolStuck && symbolAdd !== "adding" && (
        <div className="empty">
          <h1>The AI couldn’t tag the AxiA symbol</h1>
          <p>{/api key/i.test(symbol.error ?? "") ? "The analyser has no API key. Add one in Analyser settings, then try again."
            : symbolAdd === "failed" ? `AxiA couldn’t ask again: ${symbolError}` : symbol.error ? `${symbol.error} Try again.` : "Auto-tagging is off. Ask the AI to tag it."}</p>
          <div style={{ display: "flex", gap: 8 }}>
            <a className="btn primary" href="http://localhost:8770" target="_blank" rel="noopener noreferrer">Analyser settings ↗</a>
            <button className="btn" onClick={retagSymbol}>Try again</button>
          </div>
        </div>
      )}
      {symbolUntagged && (!symbolStuck || symbolAdd === "adding") && (
        <div className="empty"><h1>Tagging the AxiA symbol…</h1><p>The map appears once the AI has tagged it.</p></div>
      )}
    </div>
  );
}
