import { AXIA } from "@/lib/axia";
import { ANALYSER_OFF, friendly } from "@/lib/adding";

export const dynamic = "force-dynamic";

const ask = async (init) => {
  try {
    const res = await fetch(`${AXIA}/api/imports`, { cache: "no-store", signal: AbortSignal.timeout(5000), ...init });
    const d = await res.json();
    if (res.status === 404) return Response.json({ error: "This analyser is an older version. Close it and open it again." }, { status: 404 });
    for (const r of d.imports ?? []) if (r.error) r.error = friendly(r.error, r.url);
    return Response.json(d, { status: res.status });
  } catch { return Response.json(ANALYSER_OFF, { status: 503 }); }
};

// GET -> { imports: [{ id, kind: "link" | "json", title, url, follow, sync, items: [id], failed, added, updated, checked, error }] }
// What each link or JSON file brought in, the last changed first. follow: "pinterest" (a board) or
// "arena" (a channel) can be kept up to date; null can't.
export const GET = () => ask();

// POST { id, sync } -> keep that board or channel up to date, or stop.
export async function POST(request) {
  return ask({ method: "POST", headers: { "content-type": "application/json" }, body: await request.text() });
}
