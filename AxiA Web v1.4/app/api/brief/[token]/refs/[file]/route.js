import fs from "node:fs";
import path from "node:path";
import { findByToken, projectDir } from "@/lib/projects";

export const dynamic = "force-dynamic";

const TYPES = { ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif" };

// GET -> one of the client's references (for the brief page and the designer's project page).
export async function GET(_req, { params }) {
  const { token, file } = await params;
  const p = findByToken(token);
  const name = path.basename(file);
  if (!p || !(p.clientRefs ?? []).some((r) => r.file === name)) return new Response("not found", { status: 404 });
  try {
    const bytes = fs.readFileSync(path.join(projectDir(p.id), name));
    return new Response(bytes, { headers: { "content-type": TYPES[path.extname(name)] ?? "application/octet-stream", "cache-control": "private, max-age=86400" } });
  } catch {
    return new Response("not found", { status: 404 });
  }
}
