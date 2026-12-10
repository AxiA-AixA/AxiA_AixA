import { AXIA } from "@/lib/axia";

export const dynamic = "force-dynamic";

// GET -> { online, waiting, total, working }: how much the analyser still has to do, for the progress
// bar at the top of every page. Small on purpose: the bar asks every few seconds.
export async function GET() {
  try {
    const d = await fetch(`${AXIA}/api/library`, { cache: "no-store", signal: AbortSignal.timeout(3000) }).then((r) => r.json());
    const items = d.items ?? [];
    const waiting = items.filter((i) => i.status === "queued" || i.status === "retry").length;
    return Response.json({ online: true, waiting: Math.max(waiting, d.queue ?? 0), total: items.length, working: d.status?.working ?? "" }, { headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ online: false, waiting: 0, total: 0, working: "" });
  }
}
