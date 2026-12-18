"use server";

import { revalidatePath } from "next/cache";
import { type ActionResult, toActionError } from "@/server/action-result";
import { requireActor } from "@/server/session";
import { movePrint } from "@/server/services/prints";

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
