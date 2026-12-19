import Link from "next/link";
import { NotificationBell } from "@/components/notifications/bell";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { SignOutButton } from "@/components/sign-out-button";
import { listNotifications, unreadCount } from "@/server/services/notifications";
import { requireActor } from "@/server/session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireActor();
  const [recent, unread] = await Promise.all([listNotifications(actor, { limit: 30 }), unreadCount(actor)]);
  const nav = [
    { href: "/", label: "Board" },
    { href: "/archive", label: "Archive" },
    { href: "/settings", label: "Settings" },
    ...(actor.role === "admin" ? [{ href: "/admin", label: "Admin" }] : []),
  ];
  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900">
      <header className="border-b border-zinc-200 bg-card">
        <div className="mx-auto flex max-w-[1800px] items-center gap-6 px-4 py-2">
          <Link href="/" className="font-semibold">
            Print Backlog
          </Link>
          <nav className="flex gap-4 text-sm text-zinc-600">
            {nav.map((n) => (
              <Link key={n.href} href={n.href} className="hover:text-zinc-900">
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm text-zinc-600">
            <ThemeToggle />
            <NotificationBell initial={recent} initialUnread={unread} />
            <span>{actor.name}</span>
            <SignOutButton />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[1800px] p-4">{children}</main>
    </div>
  );
}
