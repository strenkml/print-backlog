"use client";

import { Plus, Search, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { MATERIALS } from "@/lib/materials";
import { PRIORITIES } from "@/lib/schemas/print";
import type { FilterOptions } from "@/server/services/lookups";

const selectClass = "h-9 rounded-md border border-zinc-300 bg-white px-2 text-sm";
const FILTER_KEYS = ["q", "requester", "material", "printer", "label", "priority", "needsInfo"] as const;

export function Toolbar({ options, canCreate }: { options: FilterOptions; canCreate: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");

  function setParam(key: string, value: string | null) {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname);
  }

  // Debounce the search box into the URL.
  useEffect(() => {
    if ((params.get("q") ?? "") === q.trim()) return;
    const t = setTimeout(() => setParam("q", q.trim() || null), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const active = FILTER_KEYS.some((k) => params.has(k));
  const sel = (key: string, label: string, items: { value: string; label: string }[]) => (
    <select
      aria-label={label}
      className={selectClass}
      value={params.get(key) ?? ""}
      onChange={(e) => setParam(key, e.target.value || null)}
    >
      <option value="">{label}</option>
      {items.map((i) => (
        <option key={i.value} value={i.value}>
          {i.label}
        </option>
      ))}
    </select>
  );

  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2 top-2.5 size-4 text-zinc-400" />
        <input
          type="search"
          aria-label="Search prints"
          placeholder="Search prints"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="h-9 w-56 rounded-md border border-zinc-300 bg-white pl-8 pr-2 text-sm"
        />
      </div>
      {options.requesters.length > 0 &&
        sel("requester", "Requester", options.requesters.map((r) => ({ value: r.id, label: r.name })))}
      {sel(
        "material",
        "Material",
        Object.entries(MATERIALS).map(([value, m]) => ({ value, label: m.label })),
      )}
      {sel("priority", "Priority", PRIORITIES.map((p) => ({ value: p, label: p[0].toUpperCase() + p.slice(1) })))}
      {options.printers.length > 0 &&
        sel("printer", "Printer", options.printers.map((p) => ({ value: p.id, label: p.name })))}
      {options.labels.length > 0 && sel("label", "Label", options.labels.map((l) => ({ value: l.id, label: l.name })))}
      <label className="flex items-center gap-1.5 text-sm">
        <input
          type="checkbox"
          checked={params.get("needsInfo") === "1"}
          onChange={(e) => setParam("needsInfo", e.target.checked ? "1" : null)}
        />
        Needs info
      </label>
      {active && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setQ("");
            router.replace(pathname);
          }}
        >
          <X className="size-4" /> Clear
        </Button>
      )}
      {canCreate && (
        <Button render={<Link href="/prints/new" />} nativeButton={false} size="sm" className="ml-auto">
          <Plus className="size-4" /> New print
        </Button>
      )}
    </div>
  );
}
