import { PrintersPanel } from "@/components/admin/lists-panels";
import { listPrinters } from "@/server/services/admin-lists";
import { requireActor } from "@/server/session";

export default async function PrintersPage() {
  const actor = await requireActor();
  return <PrintersPanel printers={await listPrinters(actor)} />;
}
