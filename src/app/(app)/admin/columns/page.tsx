import { ColumnsPanel } from "@/components/admin/columns-panel";
import { listColumns } from "@/server/services/lookups";
import { requireActor } from "@/server/session";

export default async function ColumnsPage() {
  await requireActor();
  const columns = await listColumns();
  return <ColumnsPanel columns={columns.map(({ id, name, isDone, notifyRequester, startsHere }) => ({ id, name, isDone, notifyRequester, startsHere }))} />;
}
