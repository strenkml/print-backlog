import Link from "next/link";
import { Logo } from "@/components/logo";
import { MainNav } from "@/components/main-nav";
import { NotificationBell } from "@/components/notifications/bell";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { UserMenu } from "@/components/user-menu";
import { countDrafts } from "@/server/services/prints";
import { listNotifications, unreadCount } from "@/server/services/notifications";
import { requireActor } from "@/server/session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireActor();
  const [recent, unread, drafts] = await Promise.all([listNotifications(actor, { limit: 30 }), unreadCount(actor), countDrafts(actor)]);
  const nav = [
    { href: "/", label: "Board" },
    ...(drafts > 0 ? [{ href: "/drafts", label: "Drafts", badge: drafts }] : []),
    { href: "/archive", label: "Archive" },
    ...(actor.role === "admin" ? [{ href: "/admin", label: "Admin" }] : []),
  ];
  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900">
      <header className="sticky top-0 z-20 border-b border-zinc-200 bg-card/95 backdrop-blur">
        <div aria-hidden className="h-1 bg-primary" />
        <div className="mx-auto flex max-w-[1800px] flex-wrap items-center gap-x-6 gap-y-1 px-4 py-2">
          <Link href="/" className="flex items-center gap-2.5 font-[family-name:var(--font-display)] text-xl font-bold tracking-tight">
            <Logo className="size-8" />
            Print Backlog
          </Link>
          <div className="order-last -mx-1 w-full overflow-x-auto sm:order-none sm:mx-0 sm:w-auto">
            <MainNav items={nav} />
          </div>
          <div className="ml-auto flex items-center gap-2 text-sm text-zinc-600">
            <ThemeToggle />
            <NotificationBell initial={recent} initialUnread={unread} />
            <UserMenu name={actor.name ?? "Account"} />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[1800px] p-4 sm:p-6">{children}</main>
    </div>
  );
}
