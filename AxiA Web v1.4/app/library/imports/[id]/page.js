import { notFound } from "next/navigation";
import { ImportGroup } from "../Imports";

export const metadata = { title: "Import · AxiA" };

export default async function Page({ params }) {
  if (process.env.NEXT_PUBLIC_DEMO) notFound();
  const { id } = await params;
  return <ImportGroup id={id} />;
}
