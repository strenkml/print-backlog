import { redirect } from "next/navigation";
import { createPrintAction } from "@/app/(app)/actions";
import { PrintForm } from "@/components/print-form/print-form";
import { can } from "@/server/authz";
import { getFilterOptions, listColumns } from "@/server/services/lookups";
import { listUsers } from "@/server/services/users";
import { requireActor } from "@/server/session";

export default async function NewPrintPage() {
  const actor = await requireActor();
  if (!can(actor, "create")) redirect("/");
  const admin = actor.role === "admin";
  const [options, users, columns] = await Promise.all([
    getFilterOptions(actor),
    admin ? listUsers(actor) : Promise.resolve([]),
    admin ? listColumns() : Promise.resolve([]),
  ]);
  const owners = users.filter((u) => !u.banned && u.id !== actor.id).map((u) => ({ id: u.id, name: u.name }));
  return (
    <>
      <h1 className="mb-4 text-xl font-semibold">New print</h1>
      <PrintForm
        mode="create"
        isAdmin={admin}
        options={{
          labels: options.labels,
          printers: options.printers,
          owners,
          columns: columns.map((c) => ({ id: c.id, name: c.name, starts: c.startsHere })),
        }}
        onSubmit={createPrintAction}
      />
    </>
  );
}
