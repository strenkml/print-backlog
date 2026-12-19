import Link from "next/link";
import { notFound } from "next/navigation";
import { requireActor } from "@/server/session";

const TABS = [
  { href: "/admin/users", label: "Users" },
  { href: "/admin/columns", label: "Columns" },
  { href: "/admin/printers", label: "Printers" },
  { href: "/admin/labels", label: "Labels" },
  { href: "/admin/settings", label: "Settings" },
];

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const actor = await requireActor();
  if (actor.role !== "admin") notFound();
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Admin</h1>
        <nav className="mt-3 flex gap-5 overflow-x-auto border-b border-zinc-200 text-sm">
          {TABS.map((t) => (
            <Link key={t.href} href={t.href} className="-mb-px border-b-2 border-transparent pb-2.5 font-medium text-zinc-600 hover:border-primary hover:text-zinc-900">
              {t.label}
            </Link>
          ))}
        </nav>
      </div>
      {children}
    </div>
  );
}
