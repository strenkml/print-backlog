import { ExternalLink } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Markdown } from "@/components/markdown";
import { AttachmentsSection } from "@/components/print/attachments";
import { CommentsSection } from "@/components/print/comments";
import { HistoryTimeline } from "@/components/print/history-timeline";
import { PrintActions } from "@/components/print/print-actions";
import { TableProgress } from "@/components/print/table-progress";
import { formatEstimate, formatNeedBy, localDateString } from "@/lib/format";
import { MATERIALS, materialLabel } from "@/lib/materials";
import { printProgress } from "@/lib/progress";
import { NotFoundError, can } from "@/server/authz";
import { listAttachments } from "@/server/services/attachments";
import { listComments, listHistory } from "@/server/services/comments";
import { getFilterOptions, listColumns } from "@/server/services/lookups";
import { getPrint } from "@/server/services/prints";
import { requireActor } from "@/server/session";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[6.5rem_1fr] gap-2 py-2 text-sm sm:grid-cols-[9rem_1fr]">
      <dt className="text-zinc-500">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

export default async function PrintPage({ params }: PageProps<"/prints/[id]">) {
  const actor = await requireActor();
  const { id } = await params;
  const print = await getPrint(actor, id).catch((e) => {
    if (e instanceof NotFoundError) notFound();
    throw e;
  });
  const [comments, history, options, columns, attachments] = await Promise.all([
    listComments(actor, id),
    listHistory(actor, id),
    getFilterOptions(actor),
    listColumns(),
    listAttachments(actor, id),
  ]);

  const admin = actor.role === "admin";
  const column = columns.find((c) => c.id === print.columnId);
  const progress = printProgress(print);
  const labelNames = Object.fromEntries(options.labels.map((l) => [l.id, l.name]));
  const printerNames = Object.fromEntries(options.printers.map((p) => [p.id, p.name]));
  const estimate = formatEstimate(print.estMinutes, print.estGrams);
  const overdue = !!print.needBy && !column?.isDone && print.needBy < localDateString(new Date());

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <Link href="/" className="text-sm text-zinc-500 hover:underline">
          ← Board
        </Link>
        <div className="mt-1 flex flex-wrap items-baseline gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">{print.title}</h1>
          {column && <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary dark:bg-zinc-200">{column.name}</span>}
          {print.isDraft && <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-900">Draft</span>}
          {print.archivedAt && <span className="rounded bg-zinc-200 px-2 py-0.5 text-xs">Archived</span>}
        </div>
      </div>

      <PrintActions
        printId={print.id}
        canEdit={can(actor, "edit", print)}
        canDelete={can(actor, "delete", print)}
        canDuplicate={can(actor, "create")}
        canMove={can(actor, "move", print)}
        columns={columns.map((c) => ({ id: c.id, name: c.name }))}
        currentColumnId={print.columnId}
        isAdmin={admin}
        archived={!!print.archivedAt}
        needsInfo={print.needsInfo}
        isDraft={print.isDraft}
      />

      {print.needsInfo && (
        <div role="status" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm">
          <strong>Needs info:</strong> {print.needsInfoNote}
          <p className="mt-1 text-xs text-amber-900">Reply in the comments below to answer.</p>
        </div>
      )}

      <dl className="divide-y divide-zinc-100 rounded-xl border border-zinc-200 bg-card px-4 shadow-sm">
        <Row label="Requested by">{print.requesterName}</Row>
        <Row label="Material">
          <span className="font-medium">{materialLabel(print.material, print.materialOther)}</span>
          {print.material !== "other" && print.material !== "any" && (
            <span className="block text-xs text-zinc-500">{MATERIALS[print.material].blurb}</span>
          )}
        </Row>
        <Row label="Color">{print.color ?? (print.colorAnyOk ? "Any color" : "—")}{print.color && print.colorAnyOk ? " (any color is fine)" : ""}</Row>
        <Row label="Quantity">
          {print.tableRows.length > 0 ? `${progress.printed} of ${progress.total} printed` : print.quantity}
        </Row>
        <Row label="Priority">{print.priority[0].toUpperCase() + print.priority.slice(1)}</Row>
        {print.needBy && (
          <Row label="Need by">
            <span className={overdue ? "font-medium text-red-700" : undefined}>
              {formatNeedBy(print.needBy)}
              {overdue ? " (overdue)" : ""}
            </span>
          </Row>
        )}
        {print.sourceUrl && (
          <Row label="Link">
            <a href={print.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
              {print.sourceUrl} <ExternalLink className="size-3" />
            </a>
          </Row>
        )}
        {print.onshapeLocation && <Row label="Onshape location">{print.onshapeLocation}</Row>}
        {print.description && <Row label="Description"><Markdown>{print.description}</Markdown></Row>}
        {print.labelIds.length > 0 && <Row label="Labels">{print.labelIds.map((l) => labelNames[l] ?? "").filter(Boolean).join(", ")}</Row>}
        {print.printerId && <Row label="Printer">{printerNames[print.printerId] ?? "—"}</Row>}
        {estimate && <Row label="Estimate">{estimate}</Row>}
      </dl>

      {print.tableRows.length > 0 && (
        <section className="space-y-1">
          <h2 className="text-sm font-semibold">Sizes</h2>
          <TableProgress printId={print.id} columns={print.tableColumns} rows={print.tableRows} canEditPrinted={admin} />
        </section>
      )}

      <AttachmentsSection printId={print.id} attachments={attachments} canEdit={can(actor, "edit", print)} />

      {!print.isDraft && <CommentsSection printId={print.id} comments={comments} currentUserId={actor.id} canComment={can(actor, "comment", print)} needsInfo={print.needsInfo} />}

      {!print.isDraft && <section className="space-y-2">
        <h2 className="text-sm font-semibold">History</h2>
        <HistoryTimeline items={history} ctx={{ columns: print.tableColumns, printers: printerNames, labels: labelNames }} />
      </section>}
    </div>
  );
}
