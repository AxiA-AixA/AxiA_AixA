import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

// Projects live in data/projects.json (kept out of git: it holds client names and answers).
// Every change is a synchronous read-modify-write, so requests in this server can't interleave.
// The file is written to a temporary file and renamed into place, so a crash mid-write can't
// leave half a file. A file that can't be read is an error, not an empty list: treating it as
// empty would let the next save overwrite every project.
//
// Project: {
//   id, name, client, word,            // word = the client's own word for the look, e.g. "minimal"
//   refs: [libraryId],                 // references picked for this project
//   edits: { [tag]: { off, note } },   // designer's changes to the generated spec
//   custom: [{ key, text }],           // points the designer added by hand
//   shared: null | { token, at, items: [specItem] },  // the brief as the client sees it (a snapshot)
//   responses: [{ at, name, items: { [key]: { vote, comment } } }],
//   opens: { count, visitors: [id], first, last },   // how often the client link was opened, and by how many browsers
//   clientRefs: [{ file, note, name, url, at }],     // images the client added on the brief page; kept in
//                                                    // data/project-files/<project id>/, never in the library
//   created, updated
// }
const root = /*turbopackIgnore: true*/ process.cwd();
const FILE = path.join(root, "data/projects.json");

export function readProjects() {
  let text;
  try { text = fs.readFileSync(FILE, "utf8"); } catch (e) {
    if (e.code === "ENOENT") return []; // no projects yet
    throw e;
  }
  try { return JSON.parse(text); } catch {
    throw new Error(`${FILE} is not valid JSON. Fix or move it; AxiA won't overwrite it.`);
  }
}

// Once a day, before the first change, the file as it was is copied to data/backups/ (the last 14
// days kept), so a mistake — a deleted project, a bad edit — can be undone by hand.
function backup() {
  try {
    const dir = path.join(path.dirname(FILE), "backups"), d = new Date();
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const to = path.join(dir, `projects-${day}.json`);
    if (fs.existsSync(to) || !fs.existsSync(FILE)) return;
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(FILE, to);
    const old = fs.readdirSync(dir).filter((f) => /^projects-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().slice(0, -14);
    for (const f of old) fs.unlinkSync(path.join(dir, f));
  } catch { /* a backup that can't be made never stops the save */ }
}

function write(list) {
  backup();
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const tmp = `${FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(list, null, 2));
  fs.renameSync(tmp, FILE);
}

export const newId = (bytes = 6) => crypto.randomBytes(bytes).toString("hex");
const now = () => new Date().toISOString();

export function createProject({ name, client = "", word = "" }) {
  const list = readProjects();
  const p = {
    id: newId(), name: String(name).slice(0, 120), client: String(client).slice(0, 120), word: String(word).slice(0, 60),
    refs: [], edits: {}, custom: [], shared: null, responses: [], created: now(), updated: now(),
  };
  list.unshift(p);
  write(list);
  return p;
}

export function getProject(id) {
  return readProjects().find((p) => p.id === id) ?? null;
}

// Designer edits. Only these fields can be changed from the page.
const EDITABLE = ["name", "client", "word", "refs", "edits", "custom"];
export function updateProject(id, patch) {
  const list = readProjects();
  const p = list.find((x) => x.id === id);
  if (!p) return null;
  for (const k of EDITABLE) if (k in patch) p[k] = patch[k];
  p.updated = now();
  write(list);
  return p;
}

export function deleteProject(id) {
  const list = readProjects();
  const next = list.filter((p) => p.id !== id);
  write(next);
  try { fs.rmSync(projectDir(id), { recursive: true, force: true }); } catch {} // the client's references go with it
  return next.length !== list.length;
}

// Freeze the current spec as the client's brief. Keeps the same link if one exists.
export function shareProject(id, items) {
  const list = readProjects();
  const p = list.find((x) => x.id === id);
  if (!p) return null;
  p.shared = { token: p.shared?.token ?? newId(12), at: now(), items };
  p.updated = now();
  write(list);
  return p;
}

export function findByToken(token) {
  return readProjects().find((p) => p.shared?.token === token) ?? null;
}

export function addResponse(token, { name, items }) {
  const list = readProjects();
  const p = list.find((x) => x.shared?.token === token);
  if (!p) return null;
  const keys = new Set(p.shared.items.map((i) => i.key));
  const clean = {};
  for (const [key, v] of Object.entries(items ?? {})) {
    if (!keys.has(key)) continue;
    const vote = ["agree", "unsure", "disagree"].includes(v?.vote) ? v.vote : null;
    const comment = String(v?.comment ?? "").slice(0, 1000);
    if (vote || comment) clean[key] = { vote, comment };
  }
  p.responses.push({ at: now(), name: String(name ?? "").slice(0, 80), items: clean });
  p.updated = now();
  write(list);
  return p;
}

// ---------- the client's side: opening the link, adding their own references ----------

// The client opened the brief. visitor: a random id their browser keeps, so people are counted once.
export function recordOpen(token, visitor) {
  const list = readProjects();
  const p = list.find((x) => x.shared?.token === token);
  if (!p) return null;
  const o = p.opens ?? { count: 0, visitors: [], first: now(), last: null };
  o.count += 1;
  o.last = now();
  const v = String(visitor ?? "").replace(/[^a-z0-9]/gi, "").slice(0, 32);
  if (v && !o.visitors.includes(v) && o.visitors.length < 500) o.visitors.push(v);
  p.opens = o;
  write(list);
  return o;
}

// Where a project's own files go (the client's references). Not the library: they belong to this project.
export const projectDir = (id) => path.join(root, "data/project-files", id.replace(/[^a-f0-9]/g, ""));
export const CLIENT_REFS_MAX = 40;
const IMAGE_EXT = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif" };
export const extFor = (type) => IMAGE_EXT[String(type).split(";")[0].trim().toLowerCase()] ?? null;

// Save image bytes the client added. -> the project, or null (no such brief). Throws a message for the client.
export function addClientRef(token, { bytes, type, name = "", url = "", note = "" }) {
  const list = readProjects();
  const p = list.find((x) => x.shared?.token === token);
  if (!p) return null;
  const ext = extFor(type);
  if (!ext) throw new Error("Only JPG, PNG, WebP or GIF images can be added.");
  if (bytes.length < 1000) throw new Error("That image is too small to read.");
  if (bytes.length > 15_000_000) throw new Error("That image is over 15 MB.");
  p.clientRefs ??= [];
  if (p.clientRefs.length >= CLIENT_REFS_MAX) throw new Error(`You can add up to ${CLIENT_REFS_MAX} images.`);
  const file = crypto.createHash("sha1").update(bytes).digest("hex").slice(0, 16) + ext;
  if (!p.clientRefs.some((r) => r.file === file)) {
    fs.mkdirSync(projectDir(p.id), { recursive: true });
    fs.writeFileSync(path.join(projectDir(p.id), file), bytes);
    p.clientRefs.push({ file, note: String(note).slice(0, 300), name: String(name).slice(0, 80), url: String(url).slice(0, 500), at: now() });
    p.updated = now();
    write(list);
  }
  return p;
}

// Remove one of the client's references (the client on the brief page, or the designer).
export function removeClientRef(project, file) {
  const list = readProjects();
  const p = list.find((x) => x.id === project.id);
  if (!p) return null;
  p.clientRefs = (p.clientRefs ?? []).filter((r) => r.file !== file);
  try { fs.unlinkSync(path.join(projectDir(p.id), path.basename(file))); } catch {}
  write(list);
  return p;
}
