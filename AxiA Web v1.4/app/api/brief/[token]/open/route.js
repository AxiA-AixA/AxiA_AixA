import { recordOpen } from "@/lib/projects";

export const dynamic = "force-dynamic";

// POST { visitor } -> counts one opening of the client link (the designer sees opens vs answers).
export async function POST(request, { params }) {
  const { visitor } = await request.json().catch(() => ({}));
  const o = recordOpen((await params).token, visitor);
  return o ? Response.json({ ok: true }) : Response.json({ error: "not found" }, { status: 404 });
}
