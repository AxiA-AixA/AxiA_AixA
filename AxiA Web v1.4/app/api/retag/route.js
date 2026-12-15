import { AXIA } from "@/lib/axia";

// POST { ids, all } -> asks the analyser to try these images again (after "Couldn't analyse").
// all: true analyses them again from scratch, even the ones already tagged (a project's "Re-analyse all").
export async function POST(request) {
  const { ids = [], all = false } = await request.json().catch(() => ({}));
  try {
    const res = await fetch(`${AXIA}/api/retag`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ ids, statuses: all ? ["failed", "new", "tagged"] : ["failed", "new"] }), signal: AbortSignal.timeout(5000),
    });
    return Response.json(await res.json(), { status: res.status });
  } catch {
    return Response.json({ error: "The AI analyser (axia-prototype) is off." }, { status: 503 });
  }
}
