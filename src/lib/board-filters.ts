import type { BoardFilters } from "@/server/services/types";
import { MATERIALS as MATERIAL_KEYS, PRIORITIES } from "./schemas/print";
import { UUID_RE } from "./uuid";

type Params = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Reads board filters from URL search params; anything invalid is ignored. */
export function parseBoardFilters(params: Params): BoardFilters {
  const f: BoardFilters = {};
  const q = first(params.q)?.trim().slice(0, 100);
  if (q) f.q = q;
  const requester = first(params.requester);
  if (requester && /^[\w-]{1,64}$/.test(requester)) f.requesterId = requester;
  const material = first(params.material);
  if (material && (MATERIAL_KEYS as readonly string[]).includes(material)) f.material = material as BoardFilters["material"];
  const printer = first(params.printer);
  if (printer && UUID_RE.test(printer)) f.printerId = printer;
  const label = first(params.label);
  if (label && UUID_RE.test(label)) f.labelId = label;
  const priority = first(params.priority);
  if (priority && (PRIORITIES as readonly string[]).includes(priority)) f.priority = priority as BoardFilters["priority"];
  const needsInfo = first(params.needsInfo);
  if (needsInfo === "1" || needsInfo === "true") f.needsInfo = true;
  return f;
}

export function boardFiltersToQuery(f: BoardFilters): string {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.requesterId) p.set("requester", f.requesterId);
  if (f.material) p.set("material", f.material);
  if (f.printerId) p.set("printer", f.printerId);
  if (f.labelId) p.set("label", f.labelId);
  if (f.priority) p.set("priority", f.priority);
  if (f.needsInfo) p.set("needsInfo", "1");
  return p.toString();
}
