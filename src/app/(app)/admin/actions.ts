"use server";

import { revalidatePath } from "next/cache";
import { type ActionResult, toActionError } from "@/server/action-result";
import type { Actor, Permissions } from "@/server/authz";
import { createLabel, createPrinter, deleteLabel, setPrinterActive } from "@/server/services/admin-lists";
import { createColumn, deleteColumn, renameColumn, reorderColumns, updateColumnFlags } from "@/server/services/columns";
import { updateAppSettings } from "@/server/services/settings";
import {
  createUser,
  deleteUser,
  resetPassword,
  setUserBanned,
  setUserRole,
  updatePermissions,
} from "@/server/services/users";
import { requireActor } from "@/server/session";

async function run<T>(fn: (actor: Actor) => Promise<T>): Promise<ActionResult<T>> {
  const actor = await requireActor();
  try {
    const data = await fn(actor);
    revalidatePath("/admin", "layout");
    revalidatePath("/");
    return { ok: true, data };
  } catch (e) {
    return { ok: false, error: toActionError(e) };
  }
}

export async function createUserAction(input: { username: string; name: string; password: string; role: "admin" | "member" }) {
  return run((a) => createUser(a, { ...input, mustChangePassword: true }));
}
export async function updatePermissionsAction(userId: string, p: Partial<Permissions>) {
  return run((a) => updatePermissions(a, userId, p));
}
export async function setBannedAction(userId: string, banned: boolean) {
  return run((a) => setUserBanned(a, userId, banned));
}
export async function setRoleAction(userId: string, role: "admin" | "member") {
  return run((a) => setUserRole(a, userId, role));
}
export async function resetPasswordAction(userId: string, password: string) {
  return run((a) => resetPassword(a, userId, password));
}
export async function deleteUserAction(userId: string) {
  return run((a) => deleteUser(a, userId));
}

export async function createColumnAction(name: string) {
  return run(async (a) => ({ id: (await createColumn(a, { name })).id }));
}
export async function renameColumnAction(id: string, name: string) {
  return run((a) => renameColumn(a, id, name));
}
export async function reorderColumnsAction(ids: string[]) {
  return run((a) => reorderColumns(a, ids));
}
export async function updateColumnFlagsAction(id: string, flags: { isDone?: boolean; notifyRequester?: boolean; startsHere?: boolean }) {
  return run((a) => updateColumnFlags(a, id, flags));
}
export async function deleteColumnAction(id: string) {
  return run((a) => deleteColumn(a, id));
}

export async function createPrinterAction(name: string) {
  return run(async (a) => ({ id: (await createPrinter(a, { name })).id }));
}
export async function setPrinterActiveAction(id: string, active: boolean) {
  return run((a) => setPrinterActive(a, id, active));
}
export async function createLabelAction(name: string, color: string) {
  return run(async (a) => ({ id: (await createLabel(a, { name, color })).id }));
}
export async function deleteLabelAction(id: string) {
  return run((a) => deleteLabel(a, id));
}

export async function updateAppSettingsAction(input: { archiveAfterDays: number; ntfyServerUrl: string | null; ntfyToken?: string | null }) {
  return run((a) => updateAppSettings(a, input));
}
