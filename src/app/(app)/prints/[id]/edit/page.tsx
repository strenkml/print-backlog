import { notFound, redirect } from "next/navigation";
import { updatePrintAction } from "@/app/(app)/actions";
import { PrintForm } from "@/components/print-form/print-form";
import { detailToInput } from "@/lib/print-form-values";
import { NotFoundError, can } from "@/server/authz";
import { getFilterOptions, listColumns } from "@/server/services/lookups";
import { getPrint } from "@/server/services/prints";
import { listUsers } from "@/server/services/users";
import { requireActor } from "@/server/session";

export default async function EditPrintPage({ params }: PageProps<"/prints/[id]/edit">) {
  const actor = await requireActor();
  const { id } = await params;
  const print = await getPrint(actor, id).catch((e) => {
    if (e instanceof NotFoundError) notFound();
    throw e;
  });
  if (!can(actor, "edit", print)) redirect(`/prints/${id}`);
  const options = await getFilterOptions(actor);
  // An admin can reassign any print's owner, and a draft's column; once it is filed, the board moves it.
  const isAdmin = actor.role === "admin";
  const [users, columns] = isAdmin ? await Promise.all([listUsers(actor), print.isDraft ? listColumns() : []]) : [[], []];
  return (
    <>
      <h1 className="mb-4 text-xl font-semibold">{print.isDraft ? "Edit draft" : "Edit print"}</h1>
      <PrintForm
        mode="edit"
        isDraft={print.isDraft}
        isAdmin={actor.role === "admin"}
        initial={isAdmin ? { ...detailToInput(print), requesterId: print.requesterId, columnId: print.isDraft ? print.columnId : null } : detailToInput(print)}
        options={{
          labels: options.labels,
          printers: options.printers,
          owners: users.filter((u) => !u.banned || u.id === print.requesterId).map((u) => ({ id: u.id, name: u.name })),
          columns: columns.map((c) => ({ id: c.id, name: c.name, starts: c.startsHere })),
        }}
        onSubmit={updatePrintAction.bind(null, id)}
      />
    </>
  );
}
