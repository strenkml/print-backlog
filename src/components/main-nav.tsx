"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export function MainNav({ items }: { items: { href: string; label: string; badge?: number }[] }) {
  const pathname = usePathname();
  const isActive = (href: string) => (href === "/" ? pathname === "/" || pathname.startsWith("/prints") : pathname.startsWith(href));
  return (
    <nav className="flex gap-1 text-sm font-medium">
      {items.map((n) => (
        <Link
          key={n.href}
          href={n.href}
          aria-current={isActive(n.href) ? "page" : undefined}
          className={cn(
            "rounded-md px-3 py-1.5 transition-colors",
            isActive(n.href) ? "bg-primary/10 text-primary dark:bg-zinc-200" : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900",
          )}
        >
          {n.label}
          {n.badge ? <span className="ml-1.5 rounded-full bg-zinc-200 px-1.5 py-0.5 text-xs">{n.badge}</span> : null}
        </Link>
      ))}
    </nav>
  );
}
