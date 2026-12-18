"use server";

import { revalidatePath } from "next/cache";
import { type ActionResult, toActionError } from "@/server/action-result";
import { requireActor } from "@/server/session";
import type { PrintInput } from "@/lib/schemas/print";
import { createPrint, movePrint, updatePrint } from "@/server/services/prints";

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

export async function createPrintAction(values: PrintInput): Promise<ActionResult<{ id: string }>> {
  const actor = await requireActor();
  try {
    const print = await createPrint(actor, values);
    revalidatePath("/");
    return { ok: true, data: { id: print.id } };
  } catch (e) {
    return { ok: false, error: toActionError(e) };
  }
}

export async function updatePrintAction(id: string, values: PrintInput): Promise<ActionResult<{ id: string }>> {
  const actor = await requireActor();
  try {
    await updatePrint(actor, id, values);
    revalidatePath("/");
    revalidatePath(`/prints/${id}`);
    return { ok: true, data: { id } };
  } catch (e) {
    return { ok: false, error: toActionError(e) };
  }
}
