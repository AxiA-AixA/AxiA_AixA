"use client";

import { useEffect, useRef, useState } from "react";
import { imgUrl } from "@/lib/axia";
import { VOTES } from "@/lib/spec";
import { AxiaLogotype, AxiaSymbol } from "../../Brand";
import Rating from "../../shared/Rating";

// The client's page: the shared spec, one point at a time. No sign-up. They agree, say they're
// not sure, or disagree, with an optional comment, then send. They can change answers and send again.
export default function Brief({ token }) {
  const [b, setB] = useState(null);
  const [missing, setMissing] = useState(false);
  const [answers, setAnswers] = useState({});
  const [name, setName] = useState("");
  const [state, setState] = useState("idle"); // idle | sending | sent | error
  const draftKey = `axia-brief-${token}`;

  useEffect(() => {
    fetch(`/api/brief/${token}`).then((r) => (r.ok ? r.json() : Promise.reject())).then(setB).catch(() => setMissing(true));
    // Count this opening for the designer (once per browser for "people"; no personal data).
    let visitor = "";
    try { visitor = localStorage.getItem("axia-visitor") ?? ""; if (!visitor) { visitor = crypto.randomUUID().replace(/-/g, ""); localStorage.setItem("axia-visitor", visitor); } } catch {}
    fetch(`/api/brief/${token}/open`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ visitor }) }).catch(() => {});
    try {
      const d = JSON.parse(localStorage.getItem(draftKey) ?? "null");
      if (d) { setAnswers(d.answers ?? {}); setName(d.name ?? ""); }
    } catch {}
  }, [token]);

  function set(key, change) {
    const next = { ...answers, [key]: { ...answers[key], ...change } };
    setAnswers(next);
    if (state === "sent") setState("idle");
    try { localStorage.setItem(draftKey, JSON.stringify({ answers: next, name })); } catch {}
  }

  async function send(e) {
    e.preventDefault();
    setState("sending");
    try {
      const res = await fetch(`/api/brief/${token}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, items: answers }) });
      setState(res.ok ? "sent" : "error");
      try { localStorage.setItem(draftKey, JSON.stringify({ answers, name })); } catch {}
    } catch { setState("error"); }
  }

  if (missing) return <section className="brief"><h1>This brief isn’t available</h1><p className="muted">The link may be wrong, or the designer has removed the project. Ask them for a new link.</p></section>;
  if (!b) return <section className="brief"><p className="muted">Loading…</p></section>;

  const answered = b.items.filter((i) => answers[i.key]?.vote).length;

  return (
    <section className="brief">
      <header className="brief-head">
        <div className="lockup" role="img" aria-label="AxiA"><AxiaSymbol height={14} /><AxiaLogotype height={13} /></div>
        <p className="eyebrow">Visual brief{b.client ? ` for ${b.client}` : ""}</p>
        <h1>{b.word ? <>What “{b.word}” means for {b.name}</> : <>The look of {b.name}</>}</h1>
        <p className="muted">Your designer read these points from the references they collected. Tell them, point by point, whether this is the look you mean. It takes about two minutes.</p>
        <div className="brief-progress" role="progressbar" aria-valuemin={0} aria-valuemax={b.items.length} aria-valuenow={answered} aria-label="Answered">
          <span style={{ width: `${(answered / b.items.length) * 100}%` }} />
        </div>
      </header>

      <form onSubmit={send}>
        <ol className="brief-items">
          {b.items.map((it, n) => {
            const a = answers[it.key] ?? {};
            return (
              <li key={it.key} className="brief-item glass">
                <div className="brief-text">
                  <span className="brief-no">{n + 1}</span>
                  <div>
                    <p className="eyebrow">{it.category}</p>
                    <h2>{it.tag}</h2>
                    {it.meaning && <p>{it.meaning}</p>}
                    {it.note && <p className="designer-note">Designer’s note: {it.note}</p>}
                    {it.count > 0 && <p className="muted">Seen in {it.count} of the references</p>}
                  </div>
                </div>
                {it.examples.length > 0 && (
                  <div className="brief-thumbs" data-zoom-group>
                    {it.examples.map((f) => <img key={f} src={imgUrl(f, { thumb: true })} alt="" loading="lazy" data-zoom />)}
                  </div>
                )}
                <div className="votes segmented" role="group" aria-label={`Your answer for ${it.tag}`}>
                  {Object.entries(VOTES).map(([k, v]) => (
                    <button type="button" key={k} aria-pressed={a.vote === k} className={k} onClick={() => set(it.key, { vote: a.vote === k ? null : k })}>
                      {v.mark} {v.label}
                    </button>
                  ))}
                </div>
                <input className="note" value={a.comment ?? ""} onChange={(e) => set(it.key, { comment: e.target.value })} placeholder="Comment (optional)" />
              </li>
            );
          })}
        </ol>

        <div className="brief-send glass">
          <label>Your name<input value={name} onChange={(e) => setName(e.target.value)} placeholder="So your designer knows who answered" /></label>
          <button className="btn primary" disabled={state === "sending"}>{state === "sending" ? "Sending…" : "Send answers"}</button>
          <p className="muted" role="status">
            {state === "sent" ? "Sent. Your designer turns your answers into the agreed brief for this project. Change anything and send again if you need to."
              : state === "error" ? "That didn’t go through. Check your connection and try again."
              : `${answered} of ${b.items.length} answered`}
          </p>
        </div>
      </form>
      <ClientRefs token={token} refs={b.clientRefs ?? []} onChange={(clientRefs) => setB({ ...b, clientRefs })} />
      {state === "sent" && <ClientFeedback token={token} name={name} />}
    </section>
  );
}

// After sending: two quick questions about the brief itself, for the AxiA team (optional).
function ClientFeedback({ token, name }) {
  const [f, setF] = useState({ clear: null, quick: null, comment: "" });
  const [done, setDone] = useState(false);
  if (done) return <p className="muted client-feedback glass">Thanks, that helps us make briefs clearer.</p>;
  async function send(e) {
    e.preventDefault();
    await fetch("/api/feedback", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind: "client", token, name, ...f }) }).catch(() => {});
    setDone(true);
  }
  return (
    <form className="client-feedback glass" onSubmit={send}>
      <h3>One last thing (optional): how was this brief?</h3>
      <Rating label="It was clear what I was agreeing to" value={f.clear} onChange={(v) => setF({ ...f, clear: v })} />
      <Rating label="Answering was quick" value={f.quick} onChange={(v) => setF({ ...f, quick: v })} />
      <input className="note" value={f.comment} onChange={(e) => setF({ ...f, comment: e.target.value })} placeholder="Anything that would make it better?" />
      <button className="btn" disabled={!f.clear && !f.quick && !f.comment.trim()}>Send to the AxiA team</button>
    </form>
  );
}

// The client's own references: images or links they want the designer to see. They stay with this
// project only (not in anyone's library). Drop, choose files, paste a link, or ⌘V a screenshot.
function ClientRefs({ token, refs, onChange }) {
  const [link, setLink] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(0);
  const [error, setError] = useState("");
  const [over, setOver] = useState(false);
  const fileInput = useRef(null);
  const src = (f) => `/api/brief/${token}/refs/${encodeURIComponent(f)}`;

  async function send(body, type, query = "") {
    setBusy((n) => n + 1); setError("");
    try {
      const res = await fetch(`/api/brief/${token}/refs${query}`, { method: "POST", headers: { "content-type": type }, body });
      const d = await res.json();
      if (d.clientRefs) onChange(d.clientRefs);
      if (d.error) setError(d.error);
      return res.ok;
    } catch { setError("That didn't go through. Check your connection and try again."); return false; }
    finally { setBusy((n) => n - 1); }
  }
  const addFiles = async (files) => {
    const images = [...files].filter((f) => f.type.startsWith("image/"));
    if (!images.length) { setError("Only images can be added (JPG, PNG, WebP or GIF)."); return; }
    for (const f of images) await send(f, f.type, `?name=${encodeURIComponent(f.name || "image")}&note=${encodeURIComponent(note)}`);
    setNote("");
  };
  async function addLink(e) {
    e.preventDefault();
    if (await send(JSON.stringify({ url: link.trim(), note }), "application/json")) { setLink(""); setNote(""); }
  }
  async function remove(file) {
    const d = await fetch(`/api/brief/${token}/refs?file=${encodeURIComponent(file)}`, { method: "DELETE" }).then((r) => r.json()).catch(() => null);
    if (d?.clientRefs) onChange(d.clientRefs);
  }
  useEffect(() => {
    const onPaste = (e) => { const f = [...(e.clipboardData?.files ?? [])]; if (f.length) { e.preventDefault(); addFiles(f); } };
    addEventListener("paste", onPaste);
    return () => removeEventListener("paste", onPaste);
  });

  return (
    <section className={`client-refs glass${over ? " over" : ""}`} aria-labelledby="client-refs-h"
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files); }}>
      <h3 id="client-refs-h">Add your own references <span className="muted">optional</span></h3>
      <p className="muted">Images that show what you mean. Only your designer sees them, with this project.</p>
      <form onSubmit={addLink} className="client-refs-add link-row">
        <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Paste an image, Pinterest or Instagram link" aria-label="Reference link" />
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="What you like about it (optional)" aria-label="Note" />
        <button className="btn primary" disabled={!link.trim() || busy > 0}>Add</button>
        <button type="button" className="btn" onClick={() => fileInput.current?.click()} disabled={busy > 0}>Upload images</button>
        <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      {(refs.length > 0 || busy > 0) && (
        <ul className="client-refs-grid">
          {refs.map((r) => (
            <li key={r.file} title={r.note}>
              <img src={src(r.file)} alt={r.note || "Your reference"} loading="lazy" />
              {r.note && <span className="client-ref-note">{r.note}</span>}
              <button type="button" className="ref-x" onClick={() => remove(r.file)} aria-label="Remove">×</button>
            </li>
          ))}
          {busy > 0 && <li className="uploading"><span className="ref-state">Importing…</span></li>}
        </ul>
      )}
      {refs.length === 0 && !busy && <p className="muted drop-hint">or drop images here</p>}
    </section>
  );
}
