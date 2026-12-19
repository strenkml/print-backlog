"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { markReadAction } from "@/app/(app)/actions";
import { formatDateTime } from "@/lib/format";
import type { NotificationDTO } from "@/server/notify/types";

const MAX_SHOWN = 50;

function parse(data: string): NotificationDTO | null {
  try {
    const v = JSON.parse(data) as Partial<NotificationDTO>;
    return typeof v?.id === "string" && typeof v.printId === "string" && typeof v.summary === "string" ? (v as NotificationDTO) : null;
  } catch {
    return null;
  }
}

export function NotificationBell({ initial, initialUnread }: { initial: NotificationDTO[]; initialUnread: number }) {
  const [items, setItems] = useState(initial);
  const [unread, setUnread] = useState(initialUnread);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const seen = useRef(new Set(initial.map((i) => i.id)));

  useEffect(() => {
    const es = new EventSource("/api/events");
    es.onmessage = (e) => {
      const dto = parse(e.data);
      if (!dto || seen.current.has(dto.id)) return;
      seen.current.add(dto.id);
      setItems((prev) => [dto, ...prev].slice(0, MAX_SHOWN));
      setUnread((u) => u + 1);
    };
    return () => es.close();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onDown = (e: MouseEvent) => root.current && !root.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open]);

  function markOne(id: string) {
    const target = items.find((i) => i.id === id);
    if (!target || target.readAt) return;
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, readAt: new Date().toISOString() } : i)));
    setUnread((u) => Math.max(0, u - 1));
    void markReadAction([id]);
  }

  function markAll() {
    const now = new Date().toISOString();
    setItems((prev) => prev.map((i) => (i.readAt ? i : { ...i, readAt: now })));
    setUnread(0);
    void markReadAction("all");
  }

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="relative rounded-md p-2 text-zinc-600 hover:bg-zinc-100"
      >
        <Bell className="size-5" />
        {unread > 0 && (
          <span aria-hidden className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-red-600 px-1 text-center text-[10px] font-medium leading-4 text-white">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-1 w-[min(22rem,calc(100vw-2rem))] rounded-lg border border-zinc-200 bg-card shadow-lg">
          <div className="flex items-center justify-between border-b border-zinc-100 px-3 py-2">
            <span className="text-sm font-semibold">Notifications</span>
            {unread > 0 && (
              <button type="button" className="text-xs text-primary hover:underline" onClick={markAll}>
                Mark all read
              </button>
            )}
          </div>
          {items.length === 0 ? (
            <p className="px-3 py-4 text-sm text-zinc-500">No notifications yet.</p>
          ) : (
            <ul className="max-h-96 divide-y divide-zinc-100 overflow-y-auto">
              {items.map((i) => (
                <li key={i.id}>
                  <Link
                    href={`/prints/${i.printId}`}
                    onClick={() => {
                      markOne(i.id);
                      setOpen(false);
                    }}
                    className={`block px-3 py-2 text-sm hover:bg-zinc-50 ${i.readAt ? "text-zinc-500" : "font-medium text-zinc-900"}`}
                  >
                    <span className="block">{i.summary}</span>
                    <time dateTime={i.createdAt} className="text-xs font-normal text-zinc-400">
                      {formatDateTime(i.createdAt)}
                    </time>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
