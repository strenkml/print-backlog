import { notFound, redirect } from "next/navigation";
import { updatePrintAction } from "@/app/(app)/actions";
import { PrintForm } from "@/components/print-form/print-form";
import { detailToInput } from "@/lib/print-form-values";
import { NotFoundError, can } from "@/server/authz";
import { getFilterOptions } from "@/server/services/lookups";
import { getPrint } from "@/server/services/prints";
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
  return (
    <>
      <h1 className="mb-4 text-xl font-semibold">{print.isDraft ? "Edit draft" : "Edit print"}</h1>
      <PrintForm
        mode="edit"
        isDraft={print.isDraft}
        isAdmin={actor.role === "admin"}
        initial={detailToInput(print)}
        options={{ labels: options.labels, printers: options.printers }}
        onSubmit={updatePrintAction.bind(null, id)}
      />
    </>
  );
}
