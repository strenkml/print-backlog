import type { PrintInput } from "@/lib/schemas/print";
import type { PrintDetail } from "@/server/services/types";

export function emptyPrintInput(): PrintInput {
  return {
    title: "",
    description: "",
    sourceUrl: "",
    onshapeLocation: "",
    material: "any",
    materialOther: "",
    color: "",
    colorAnyOk: false,
    quantity: 1,
    priority: "normal",
    needBy: "",
    labelIds: [],
    tableColumns: [],
    tableRows: [],
    printerId: null,
    estMinutes: null,
    estGrams: null,
  };
}

/** Maps a stored print to form values (nulls become "" so inputs stay controlled). */
export function detailToInput(d: PrintDetail): PrintInput {
  return {
    title: d.title,
    description: d.description ?? "",
    sourceUrl: d.sourceUrl ?? "",
    onshapeLocation: d.onshapeLocation ?? "",
    material: d.material,
    materialOther: d.materialOther ?? "",
    color: d.color ?? "",
    colorAnyOk: d.colorAnyOk,
    quantity: d.quantity,
    priority: d.priority,
    needBy: d.needBy ?? "",
    labelIds: d.labelIds,
    tableColumns: d.tableColumns,
    tableRows: d.tableRows.map((r) => ({
      id: r.id,
      values: r.values as Record<string, string | number | null>,
      qty: r.qty,
      printedCount: r.printedCount,
    })),
    printerId: d.printerId,
    estMinutes: d.estMinutes,
    estGrams: d.estGrams,
  };
}
