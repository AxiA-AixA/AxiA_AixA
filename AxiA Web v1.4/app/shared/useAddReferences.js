"use client";

import { useEffect, useRef, useState } from "react";

const LINK = /https?:\/\/[^\s"'<>]+/g;

// Adding references: files, pasted screenshots, links, drag and drop anywhere on the page.
// endpoint: where to send them (a project's /api/projects/<id>/add, or /api/library/add).
//   addFiles(files), addLinks(text)
//   uploading  how many are on their way;  error  the last problem, in words;  dragging  a drag is over the page
// onResult(response) gets each answer ({ refs?, added, errors }); before() runs first (e.g. send pending
// edits), after() once done (read the library again). `linkInput` is the link field.
// The popup that shows while references are being imported, and what came of it.
export function ImportNotice({ notice }) {
  if (!notice) return null;
  return (
    <div className={`import-notice glass${notice.busy ? " busy" : notice.ok ? " ok" : " bad"}`} role="status" aria-live="polite">
      {notice.busy ? <span className="spin" aria-hidden="true" /> : <span className="mark" aria-hidden="true">{notice.ok ? "✓" : "!"}</span>}
      <span>{notice.text}</span>
    </div>
  );
}

export function useAddReferences(endpoint, { onResult = () => {}, before = async () => {}, after = async () => {}, linkInput }) {
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  // What the "Importing" popup says: { busy, text } while adding, then the result for a few seconds.
  const [notice, setNotice] = useState(null);
  const noticeTimer = useRef(null);
  const tell = (n, ms = 0) => {
    clearTimeout(noticeTimer.current);
    setNotice(n);
    if (ms) noticeTimer.current = setTimeout(() => setNotice(null), ms);
  };
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const finish = (added, errors) => (added && dispatchEvent(new Event("axia-analysing")), tell(
    added ? { text: `Added ${plural(added, "reference")}${errors ? ` · ${errors} didn't work` : ""}. AxiA is tagging ${added === 1 ? "it" : "them"} now.`, ok: true }
      : { text: errors ? "Nothing was added." : "Already in your library.", ok: !errors },
    4500));

  async function addFiles(files) {
    const images = [...files].filter((f) => f.type.startsWith("image/"));
    if (!images.length) { setError("Only image files can be added (JPG, PNG, WebP, GIF)."); return; }
    setError("");
    await before();
    setUploading((n) => n + images.length);
    tell({ busy: true, text: `Importing ${plural(images.length, "image")}…` });
    const errors = [];
    let added = 0;
    for (const f of images) {
      try {
        const res = await fetch(`${endpoint}?name=${encodeURIComponent(f.name || "pasted image")}`, { method: "POST", headers: { "content-type": f.type }, body: f });
        const d = await res.json();
        onResult(d);
        added += d.added?.length ?? 0;
        errors.push(...(d.errors ?? []).map((e) => e.error), ...(d.error ? [d.error] : []));
      } catch { errors.push("Upload failed. Check that AxiA is still running."); }
      setUploading((n) => n - 1);
    }
    await after();
    if (errors.length) setError(errors[0]);
    finish(added, errors.length);
  }

  // Returns true if every link was added.
  async function addLinks(text) {
    const urls = [...new Set(text.match(LINK) ?? [])];
    if (!urls.length) { setError("Paste a link that starts with http."); return false; }
    setError("");
    await before();
    setUploading((n) => n + urls.length);
    tell({ busy: true, text: `Importing ${plural(urls.length, "link")}… boards and channels can take a minute` });
    let ok = false, added = 0, failed = urls.length;
    try {
      const res = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ urls }) });
      const d = await res.json();
      onResult(d);
      const err = d.error ?? d.errors?.[0]?.error;
      if (err) setError(d.errors?.length > 1 ? `${d.errors.length} links didn't work. ${err}` : err);
      ok = !err;
      added = d.added?.length ?? 0; failed = d.error ? urls.length : d.errors?.length ?? 0;
    } catch { setError("Couldn't add the link. Check that AxiA is still running."); }
    setUploading((n) => n - urls.length);
    await after();
    finish(added, failed);
    return ok;
  }

  // ⌘V anywhere: images go in as files; links go in when you're not typing in another field.
  // Drop anywhere: files or links. The handlers read the latest functions through a ref.
  const latest = useRef({ addFiles, addLinks });
  latest.current = { addFiles, addLinks };
  useEffect(() => {
    const onPaste = (e) => {
      const files = [...(e.clipboardData?.files ?? [])];
      if (files.length) { e.preventDefault(); latest.current.addFiles(files); return; }
      const el = document.activeElement;
      const inField = /INPUT|TEXTAREA/.test(el?.tagName ?? "") && el !== linkInput.current;
      const text = e.clipboardData?.getData("text") ?? "";
      if (!inField && /https?:\/\//.test(text)) { e.preventDefault(); latest.current.addLinks(text); }
    };
    const onOver = (e) => {
      if ([...(e.dataTransfer?.types ?? [])].some((t) => t === "Files" || t === "text/uri-list")) { e.preventDefault(); setDragging(true); }
    };
    const onLeave = (e) => { if (!e.relatedTarget) setDragging(false); };
    const onDrop = (e) => {
      e.preventDefault(); setDragging(false);
      if (e.dataTransfer.files.length) latest.current.addFiles(e.dataTransfer.files);
      else { const u = e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text"); if (u) latest.current.addLinks(u); }
    };
    const events = { paste: onPaste, dragover: onOver, dragleave: onLeave, drop: onDrop };
    for (const [type, fn] of Object.entries(events)) addEventListener(type, fn);
    return () => { for (const [type, fn] of Object.entries(events)) removeEventListener(type, fn); };
  }, [linkInput]);

  return { addFiles, addLinks, uploading, error, setError, dragging, notice };
}
