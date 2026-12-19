"use server";

import { revalidatePath } from "next/cache";
import { type ActionResult, toActionError } from "@/server/action-result";
import { requireActor } from "@/server/session";
import type { PrintInput } from "@/lib/schemas/print";
import { markRead } from "@/server/services/notifications";
import { removeAttachment } from "@/server/services/attachments";
import { addComment, editComment } from "@/server/services/comments";
import { duplicatePrint, setAllPrinted, setArchived, setNeedsInfo, setPrintedCount } from "@/server/services/print-actions";
import { createPrint, deletePrint, movePrint, publishPrint, updatePrint } from "@/server/services/prints";

export async function moveAction(
  printId: string,
  columnId: string,
  beforeId: string | null,
): Promise<ActionResult> {
  const actor = await requireActor();
  try {
    await movePrint(actor, printId, { columnId, beforeId });
  } catch (e) {
    return { ok: false, error: toActionError(e) };
  }
  revalidatePath("/");
  return { ok: true, data: undefined };
}

export async function createPrintAction(values: PrintInput, draft = false): Promise<ActionResult<{ id: string }>> {
  const actor = await requireActor();
  try {
    const print = await createPrint(actor, values, { draft });
    revalidatePath("/");
    revalidatePath("/drafts");
    return { ok: true, data: { id: print.id } };
  } catch (e) {
    return { ok: false, error: toActionError(e) };
  }
}

export async function updatePrintAction(id: string, values: PrintInput, draft = false): Promise<ActionResult<{ id: string }>> {
  const actor = await requireActor();
  try {
    // Saving a draft keeps it a draft; any other save also files a draft (and is a plain edit otherwise).
    await updatePrint(actor, id, values, { publish: !draft });
    revalidatePath("/");
    revalidatePath("/drafts");
    revalidatePath(`/prints/${id}`);
    return { ok: true, data: { id } };
  } catch (e) {
    return { ok: false, error: toActionError(e) };
  }
}

/** Runs a service call for the signed-in user and maps errors to an ActionResult. */
async function run<T>(printId: string | null, fn: (actor: Awaited<ReturnType<typeof requireActor>>) => Promise<T>): Promise<ActionResult<T>> {
  const actor = await requireActor();
  try {
    const data = await fn(actor);
    revalidatePath("/");
    if (printId) revalidatePath(`/prints/${printId}`);
    return { ok: true, data };
  } catch (e) {
    return { ok: false, error: toActionError(e) };
  }
}

export async function duplicateAction(id: string) {
  return run(null, async (a) => ({ id: (await duplicatePrint(a, id)).id }));
}
export async function archiveAction(id: string, archived: boolean) {
  return run(id, (a) => setArchived(a, id, archived));
}
export async function deleteAction(id: string) {
  revalidatePath("/drafts");
  return run(id, (a) => deletePrint(a, id));
}
export async function publishAction(id: string) {
  revalidatePath("/drafts");
  return run(id, async (a) => ({ id: (await publishPrint(a, id)).id }));
}
export async function needsInfoAction(id: string, note: string | null) {
  return run(id, (a) => setNeedsInfo(a, id, note));
}
export async function addCommentAction(printId: string, body: string) {
  return run(printId, (a) => addComment(a, printId, body));
}
export async function editCommentAction(printId: string, commentId: string, body: string) {
  return run(printId, (a) => editComment(a, commentId, body));
}
export async function setPrintedAction(printId: string, rowId: string, printedCount: number) {
  return run(printId, (a) => setPrintedCount(a, printId, rowId, printedCount));
}
export async function setAllPrintedAction(printId: string) {
  return run(printId, (a) => setAllPrinted(a, printId));
}
export async function removeAttachmentAction(printId: string, attachmentId: string) {
  return run(printId, (a) => removeAttachment(a, attachmentId));
}

export async function markReadAction(ids: string[] | "all"): Promise<ActionResult<void>> {
  const actor = await requireActor();
  try {
    await markRead(actor, ids);
    return { ok: true, data: undefined };
  } catch (e) {
    return { ok: false, error: toActionError(e) };
  }
}
