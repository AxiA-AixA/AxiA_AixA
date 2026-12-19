import Link from "next/link";

// The Library's two views: every reference, or what each link and file brought in.
export default function LibraryTabs({ on }) {
  return (
    <nav className="segmented lib-tabs" aria-label="Library">
      <Link href="/library" aria-current={on === "all" ? "page" : undefined}>References</Link>
      <Link href="/library/imports" aria-current={on === "imports" ? "page" : undefined}>Imports</Link>
    </nav>
  );
}
