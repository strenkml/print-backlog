import { LabelsPanel } from "@/components/admin/lists-panels";
import { listLabels } from "@/server/services/admin-lists";
import { requireActor } from "@/server/session";

export default async function LabelsPage() {
  const actor = await requireActor();
  return <LabelsPanel labels={await listLabels(actor)} />;
}
