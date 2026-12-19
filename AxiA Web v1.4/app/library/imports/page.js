import { notFound } from "next/navigation";
import { ImportList } from "./Imports";

export const metadata = { title: "Imports · AxiA" };

export default function Page() {
  if (process.env.NEXT_PUBLIC_DEMO) notFound();
  return <ImportList />;
}
