import { redirect } from "next/navigation";
import { createPrintAction } from "@/app/(app)/actions";
import { PrintForm } from "@/components/print-form/print-form";
import { can } from "@/server/authz";
import { getFilterOptions } from "@/server/services/lookups";
import { requireActor } from "@/server/session";

export default async function NewPrintPage() {
  const actor = await requireActor();
  if (!can(actor, "create")) redirect("/");
  const options = await getFilterOptions(actor);
  return (
    <>
      <h1 className="mb-4 text-xl font-semibold">New print</h1>
      <PrintForm
        mode="create"
        isAdmin={actor.role === "admin"}
        options={{ labels: options.labels, printers: options.printers }}
        onSubmit={createPrintAction}
      />
    </>
  );
}
