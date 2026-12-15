import { addClientRef, extFor, findByToken, removeClientRef } from "@/lib/projects";

export const dynamic = "force-dynamic";

// The client adds their own references on the brief page. They are kept with the project only
// (data/project-files/<id>/), not in the designer's library.
//   POST image bytes (content-type image/*, ?name=…&note=…)  or  JSON { url, note }  -> { clientRefs }
//   DELETE ?file=…  -> { clientRefs }
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36";
const LIMIT = 15_000_000;
const list = (p) => (p.clientRefs ?? []).map(({ file, note, at }) => ({ file, note, at }));

async function get(url) {
  const res = await fetch(url, { headers: { "user-agent": UA, accept: "*/*" }, redirect: "follow", signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`That page answered ${res.status}. Save the image and drop it here instead.`);
  const type = res.headers.get("content-type") ?? "";
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length > LIMIT) throw new Error("That image is over 15 MB.");
  return { type, bytes, final: res.url };
}

// A link to an image, or to a page with a preview image (Pinterest pin, Instagram post, Are.na block…).
async function imageFromLink(url) {
  const first = await get(url);
  if (extFor(first.type)) return first;
  const html = first.bytes.toString("utf8");
  const meta = (prop) => html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*content=["']([^"']+)`, "i"))?.[1]
    ?? html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${prop}["']`, "i"))?.[1];
  const img = meta("og:image") ?? meta("twitter:image");
  if (!img) throw new Error("No image found at that link (the page may need a login). Save the image and drop it here instead.");
  const found = await get(new URL(img.replace(/&amp;/g, "&"), first.final).href);
  if (!extFor(found.type)) throw new Error("That link's preview isn't an image.");
  return found;
}

export async function POST(request, { params }) {
  const token = (await params).token;
  if (!findByToken(token)) return Response.json({ error: "This brief isn't available." }, { status: 404 });
  try {
    const type = request.headers.get("content-type") ?? "";
    let p;
    if (type.startsWith("image/")) {
      const q = new URL(request.url).searchParams;
      const bytes = Buffer.from(await request.arrayBuffer());
      p = addClientRef(token, { bytes, type, name: q.get("name") ?? "", note: q.get("note") ?? "" });
    } else {
      const { url = "", note = "" } = await request.json().catch(() => ({}));
      if (!/^https?:\/\//.test(url)) return Response.json({ error: "Paste a link that starts with http." }, { status: 400 });
      const img = await imageFromLink(url);
      p = addClientRef(token, { bytes: img.bytes, type: img.type, url, note });
    }
    return Response.json({ clientRefs: list(p) });
  } catch (e) {
    const msg = /timeout|aborted/i.test(e.message) ? "That link took too long to answer." : /fetch failed/i.test(e.message) ? "Couldn't open that link." : e.message;
    return Response.json({ error: msg }, { status: 400 });
  }
}

export async function DELETE(request, { params }) {
  const p = findByToken((await params).token);
  if (!p) return Response.json({ error: "not found" }, { status: 404 });
  const file = new URL(request.url).searchParams.get("file") ?? "";
  return Response.json({ clientRefs: list(removeClientRef(p, file)) });
}
