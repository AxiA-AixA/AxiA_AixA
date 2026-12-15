"use client";

import { useEffect, useState } from "react";
import PageHeader from "../../shell/PageHeader";

// The feedback in one place: averages, then every answer. "Copy for Google Sheets" copies the rows
// (tab-separated, same columns as the sheet's feedback tabs) to paste under the last row there.
const COLUMNS = {
  designer: [["at", "Date"], ["name", "Name"], ["role", "Role"], ["tried", "Tried"], ["easy", "Easy to use"], ["spec", "Spec matched"], ["use", "Would use"], ["worked", "What worked"], ["confusing", "What was confusing"], ["missing", "What's missing"]],
  client: [["at", "Date"], ["project", "Project"], ["name", "Name"], ["clear", "Brief was clear"], ["quick", "Answering was quick"], ["comment", "Comment"]],
};
const RATED = { designer: ["easy", "spec", "use"], client: ["clear", "quick"] };
const TITLES = { designer: "Designers", client: "Clients" };

const cell = (e, k) => (k === "at" ? e.at.slice(0, 16).replace("T", " ") : Array.isArray(e[k]) ? e[k].join(", ") : e[k] ?? "");
const avg = (list, k) => { const v = list.map((e) => e[k]).filter((x) => x != null); return v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : "–"; };
const tsv = (kind, list) => list.map((e) => COLUMNS[kind].map(([k]) => String(cell(e, k)).replace(/[\t\n\r]+/g, " ")).join("\t")).join("\n");
const csv = (kind, list) => [COLUMNS[kind].map(([, h]) => h), ...list.map((e) => COLUMNS[kind].map(([k]) => cell(e, k)))]
  .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");

export default function Summary() {
  const [all, setAll] = useState(null);
  const [copied, setCopied] = useState("");
  const [projects, setProjects] = useState([]);
  useEffect(() => { fetch("/api/feedback").then((r) => r.json()).then(setAll).catch(() => setAll([])); }, []);
  useEffect(() => { fetch("/api/projects").then((r) => r.json()).then((l) => setProjects(l.filter((p) => p.shared))).catch(() => {}); }, []);
  if (!all) return <section className="feedback"><p className="muted">Loading…</p></section>;

  function copy(kind, list) {
    navigator.clipboard?.writeText(tsv(kind, list)).then(() => { setCopied(kind); setTimeout(() => setCopied(""), 1500); });
  }
  function download(kind, list) {
    const url = URL.createObjectURL(new Blob(["﻿" + csv(kind, list)], { type: "text/csv" }));
    Object.assign(document.createElement("a"), { href: url, download: `axia-feedback-${kind}.csv` }).click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="feedback">
      <PageHeader title="Feedback" sub="Designers answer from the sidebar (or the /feedback link); clients answer after sending a brief. Copy the rows into the “피드백 디자이너” and “피드백 클라이언트” tabs of the axia-tech-validation sheet." />
      <LinkStats projects={projects} />
      {["designer", "client"].map((kind) => {
        const list = all.filter((e) => e.kind === kind).sort((a, b) => b.at.localeCompare(a.at));
        return (
          <div key={kind} className="feedback-block glass">
            <div className="row">
              <h2>{TITLES[kind]} <span className="muted">{list.length}</span></h2>
              <span className="grow" />
              <button className="btn" disabled={!list.length} onClick={() => copy(kind, list)}>{copied === kind ? "Copied" : "Copy for Google Sheets"}</button>
              <button className="btn" disabled={!list.length} onClick={() => download(kind, list)}>Download CSV</button>
            </div>
            <div className="averages">
              {RATED[kind].map((k) => (
                <div key={k}><b>{avg(list, k)}</b><span>{COLUMNS[kind].find(([c]) => c === k)[1]}</span></div>
              ))}
            </div>
            {list.length ? (
              <div className="table-wrap">
                <table>
                  <thead><tr>{COLUMNS[kind].map(([k, h]) => <th key={k}>{h}</th>)}</tr></thead>
                  <tbody>{list.map((e) => <tr key={e.id}>{COLUMNS[kind].map(([k]) => <td key={k}>{cell(e, k)}</td>)}</tr>)}</tbody>
                </table>
              </div>
            ) : <p className="muted">No answers yet.</p>}
          </div>
        );
      })}
    </section>
  );
}

// Client links: how many shared briefs were opened, answered and agreed with (per project and in total).
function LinkStats({ projects }) {
  if (!projects.length) return null;
  const sum = (k) => projects.reduce((a, p) => a + (p[k] ?? 0), 0);
  const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : "–");
  const opened = projects.filter((p) => p.opens > 0).length, answered = projects.filter((p) => p.responses > 0).length;
  const votes = sum("answered"), agreed = sum("agreed");
  return (
    <div className="feedback-block glass">
      <div className="row"><h2>Client links <span className="muted">{projects.length} shared</span></h2></div>
      <div className="averages">
        <div><b>{pct(opened, projects.length)}</b><span>Links opened ({opened} of {projects.length})</span></div>
        <div><b>{pct(answered, opened)}</b><span>Opened links answered ({answered} of {opened})</span></div>
        <div><b>{pct(agreed, votes)}</b><span>Points agreed ({agreed} of {votes} answers)</span></div>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Project</th><th>Client</th><th>Opened</th><th>People</th><th>Answers sent</th><th>Agreed</th><th>Open questions</th><th>Their references</th></tr></thead>
          <tbody>{projects.map((p) => (
            <tr key={p.id}><td><a href={`/project/${p.id}`}>{p.name}</a></td><td>{p.client}</td><td>{p.opens}</td><td>{p.people}</td><td>{p.responses}</td>
              <td>{p.agreed} of {p.items} ({pct(p.agreed, p.answered)})</td><td>{p.open}</td><td>{p.clientRefs}</td></tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  );
}
