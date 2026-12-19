"use client";

// Import history: what each pasted link or JSON file brought into the library (the analyser keeps it).
// ImportList shows them all; ImportGroup is one of them, with its references. A Pinterest board or an
// Are.na channel can be kept up to date there: the analyser then brings in new pictures by itself.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { fetchLibrary, OFFLINE } from "@/lib/client/library";
import { hostOf } from "@/lib/links";
import RefGrid from "../../shared/RefGrid";
import RefDetail from "../../shared/RefDetail";
import PageHeader from "../../shell/PageHeader";
import LibraryTabs from "../LibraryTabs";

const POLL_MS = 4000;
const FOLLOW = { pinterest: "Pinterest board", arena: "Are.na channel" };
const kindOf = (r) => (r.kind === "json" ? "Instagram JSON" : FOLLOW[r.follow] ?? hostOf(r.url));
const nameOf = (r) => r.title || r.url;
const count = (n) => `${n} reference${n === 1 ? "" : "s"}`;
const when = (t) => new Date(t.replace(" ", "T")).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

// { imports: null until loaded, error, reload }. Each import's items are library entries (deleted ones left out).
function useImports() {
  const [lib, setLib] = useState(null);
  const [list, setList] = useState(null);
  const [error, setError] = useState("");
  const etag = useRef(null);
  const reload = useCallback(async () => {
    const [l, r] = await Promise.all([
      fetchLibrary(etag.current).catch(() => OFFLINE),
      fetch("/api/library/imports", { cache: "no-store" }).then((x) => x.json()).catch(() => ({ error: "Couldn't reach AxiA." })),
    ]);
    if (l) { etag.current = l.etag; setLib(l); }
    setError(r.error ?? "");
    if (r.imports) setList(r.imports);
  }, []);
  useEffect(() => { reload(); const t = setInterval(reload, POLL_MS); return () => clearInterval(t); }, [reload]);
  const imports = useMemo(() => {
    if (!lib || !list) return null;
    const byId = new Map(lib.items.map((e) => [e.id, e]));
    return list.map((r) => ({ ...r, items: r.items.map((id) => byId.get(id)).filter(Boolean) }));
  }, [lib, list]);
  return { imports, error, reload };
}

export function ImportList() {
  const { imports, error } = useImports();
  return (
    <section className="library">
      <LibraryTabs on="imports" />
      {error && <p className="notice glass" role="alert">{error}</p>}
      {!imports && !error && <p className="muted grid-empty">Loading…</p>}
      {imports?.length === 0 && <p className="muted grid-empty">Nothing here yet. Links and JSON files you add from now on are listed here.</p>}
      {imports?.length > 0 && (
        <ul className="import-list">
          {imports.map((r) => (
            <li key={r.id}>
              <Link href={`/library/imports/${r.id}`} className="import-row">
                <span className="import-thumbs" aria-hidden="true">{r.items.slice(0, 4).map((e) => <img key={e.id} src={e.thumb} alt="" loading="lazy" />)}</span>
                <span className="import-name"><b>{nameOf(r)}</b><span className="muted">{kindOf(r)}</span></span>
                {r.sync && <span className="import-sync">{r.error ? "Couldn’t update" : "Keeps updating"}</span>}
                <span className="muted">{count(r.items.length)}</span>
                <span className="muted import-date">{when(r.updated)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function ImportGroup({ id }) {
  const { imports, error, reload } = useImports();
  const [open, setOpen] = useState(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState("");
  const r = imports?.find((x) => x.id === id);

  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") setOpen(null); };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  async function setSync(sync) {
    setSaving(true); setFailed("");
    try {
      const res = await fetch("/api/library/imports", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, sync }) });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error);
      await reload();
    } catch (e) { setFailed(e.message || "Couldn't save that."); }
    setSaving(false);
  }

  return (
    <section className="library">
      <LibraryTabs on="imports" />
      {(failed || error) && <p className="notice glass" role="alert">{failed || error}</p>}
      {!r && !error && <p className="muted grid-empty">{imports ? "This import isn’t in the history." : "Loading…"}</p>}
      {r && (
        <>
          <PageHeader title={nameOf(r)} sub={`${kindOf(r)} · ${count(r.items.length)} · added ${when(r.added)}${r.failed ? ` · ${r.failed} failed` : ""}`}>
            {/^https?:/.test(r.url) && <a className="btn" href={r.url} target="_blank" rel="noopener noreferrer">Open on {hostOf(r.url)} ↗</a>}
          </PageHeader>
          {r.follow && (
            <div className="sync-bar glass">
              <div>
                <b id="sync-label">Keep updating</b>
                <p className="muted">
                  {r.sync
                    ? r.error ? `Couldn’t check: ${r.error}` : r.checked ? `Last checked ${when(r.checked)}. Checks every hour while the analyser is on.` : "Checking now…"
                    : `Bring in new pictures from this ${r.follow === "arena" ? "channel" : "board"} automatically.`}
                  {r.follow === "pinterest" && " Pinterest only shows the latest 25 or so pins."}
                </p>
              </div>
              <button type="button" role="switch" aria-checked={r.sync} aria-labelledby="sync-label" className="switch" disabled={saving} onClick={() => setSync(!r.sync)} />
            </div>
          )}
          <RefGrid items={r.items} onOpen={setOpen} empty="Its references were deleted from the library." />
        </>
      )}
      {open && (
        <aside className="inspector" aria-label="Selected reference">
          <RefDetail entry={open} onClose={() => setOpen(null)} />
        </aside>
      )}
    </section>
  );
}
