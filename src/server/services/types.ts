import type { TableColumnDef } from "@/db/schema";
import type { TableRowSnapshot } from "@/server/history";

export type Material = "pla" | "petg" | "tpu" | "asa" | "abs" | "other" | "any";
export type Priority = "low" | "normal" | "high" | "urgent";

export type PrintDetail = {
  id: string;
  isDraft: boolean;
  title: string;
  description: string | null;
  sourceUrl: string | null;
  onshapeLocation: string | null;
  material: Material;
  materialOther: string | null;
  color: string | null;
  colorAnyOk: boolean;
  quantity: number;
  priority: Priority;
  /** YYYY-MM-DD */
  needBy: string | null;
  columnId: string;
  position: string;
  requesterId: string;
  requesterName: string;
  printerId: string | null;
  estMinutes: number | null;
  estGrams: number | null;
  needsInfo: boolean;
  needsInfoNote: string | null;
  tableColumns: TableColumnDef[];
  tableRows: TableRowSnapshot[];
  labelIds: string[];
  duplicatedFromId: string | null;
  completedAt: Date | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type BoardCard = {
  id: string;
  title: string;
  material: Material;
  materialOther: string | null;
  color: string | null;
  colorAnyOk: boolean;
  quantity: number;
  priority: Priority;
  needBy: string | null;
  columnId: string;
  position: string;
  requesterId: string;
  requesterName: string;
  printerId: string | null;
  estMinutes: number | null;
  estGrams: number | null;
  needsInfo: boolean;
  labelIds: string[];
  /** Sum of table row qty / printedCount; 0/0 when the print has no table rows. */
  rowQty: number;
  rowPrinted: number;
  /** First image attachment, shown as the card thumbnail. */
  thumbnailId: string | null;
  archivedAt: Date | null;
};

export type BoardColumn = {
  id: string;
  name: string;
  position: number;
  isDone: boolean;
  notifyRequester: boolean;
  cards: BoardCard[];
};

export type BoardFilters = {
  q?: string;
  requesterId?: string;
  material?: Material;
  printerId?: string;
  labelId?: string;
  priority?: Priority;
  needsInfo?: boolean;
  includeArchived?: boolean;
  /** Only archived prints (the archive page). Wins over includeArchived. */
  archivedOnly?: boolean;
};
