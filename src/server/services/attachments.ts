import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { type Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { and, asc, count, eq } from "drizzle-orm";
import sharp from "sharp";
import { db } from "@/db";
import { attachments, user } from "@/db/schema";
import { UUID_RE } from "@/lib/uuid";
import { type Actor, ForbiddenError, NotFoundError, PayloadTooLargeError, ValidationError, can } from "@/server/authz";
import { recordEvent, transact } from "./events";
import { loadVisible } from "./print-internals";

export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
export const MAX_ATTACHMENTS_PER_PRINT = 20;
const THUMB_SIZE = 320;

const IMAGE_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
};
const MODEL_EXT: Record<string, string> = {
  stl: "model/stl",
  "3mf": "model/3mf",
  step: "model/step",
  stp: "model/step",
  obj: "model/obj",
  f3d: "application/octet-stream",
};

export type AttachmentDTO = {
  id: string;
  printId: string;
  filename: string;
  mime: string;
  size: number;
  kind: "image" | "model";
  createdAt: string;
  uploaderName: string;
};

function uploadDir(): string {
  return path.resolve(/* turbopackIgnore: true */ process.env.UPLOAD_DIR ?? "./uploads");
}

/** Storage names are server-generated UUIDs; anything else never touches the filesystem. */
function storageFile(storagePath: string, thumb = false): string {
  if (!/^[0-9a-f-]{36}$/.test(storagePath)) throw new NotFoundError();
  return path.join(/* turbopackIgnore: true */ uploadDir(), thumb ? `${storagePath}.thumb.webp` : storagePath);
}

/** Display name only: drops directories and control characters. Never used as a path. */
function cleanFilename(raw: string): string {
  const base = raw.split(/[\\/]/).pop() ?? "";
  const cleaned = base.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 200);
  return cleaned || "file";
}

function classify(filename: string): { kind: "image" | "model"; mime: string } {
  const ext = filename.includes(".") ? filename.split(".").pop()!.toLowerCase() : "";
  if (IMAGE_EXT[ext]) return { kind: "image", mime: IMAGE_EXT[ext] };
  if (MODEL_EXT[ext]) return { kind: "model", mime: MODEL_EXT[ext] };
  throw new ValidationError("Unsupported file type. Use PNG, JPG, WebP, GIF, STL, 3MF, STEP, OBJ or F3D.");
}

const toDTO = (a: typeof attachments.$inferSelect, uploaderName: string): AttachmentDTO => ({
  id: a.id,
  printId: a.printId,
  filename: a.filename,
  mime: a.mime,
  size: a.size,
  kind: a.kind,
  createdAt: a.createdAt.toISOString(),
  uploaderName,
});

async function removeStored(storagePath: string) {
  await rm(storageFile(storagePath), { force: true });
  await rm(storageFile(storagePath, true), { force: true });
}

/**
 * Streams an upload to disk under a random name. Checks permission, type and per-print count
 * before reading anything; validates images by decoding them (which also makes the thumbnail).
 */
export async function saveAttachment(
  actor: Actor,
  printId: string,
  file: { filename: string; mime: string; stream: Readable },
): Promise<AttachmentDTO> {
  const print = await loadVisible(db, actor, printId);
  if (!can(actor, "edit", print)) throw new ForbiddenError();

  const filename = cleanFilename(file.filename);
  const { kind, mime } = classify(filename); // mime comes from the extension, never from the client

  const [{ n }] = await db.select({ n: count() }).from(attachments).where(eq(attachments.printId, printId));
  if (n >= MAX_ATTACHMENTS_PER_PRINT) {
    throw new ValidationError(`A print can have at most ${MAX_ATTACHMENTS_PER_PRINT} files`);
  }

  const storagePath = crypto.randomUUID();
  const dest = storageFile(storagePath);
  await mkdir(uploadDir(), { recursive: true });

  let size = 0;
  const limiter = new Transform({
    transform(chunk: Buffer, _enc, cb) {
      size += chunk.length;
      if (size > MAX_UPLOAD_BYTES) cb(new PayloadTooLargeError(`Files can be at most ${MAX_UPLOAD_BYTES / 1024 / 1024} MB`));
      else cb(null, chunk);
    },
  });

  try {
    await pipeline(file.stream, limiter, createWriteStream(dest, { flags: "wx" }));
    if (kind === "image") {
      try {
        await sharp(dest, { limitInputPixels: 80_000_000 })
          .rotate()
          .resize(THUMB_SIZE, THUMB_SIZE, { fit: "inside", withoutEnlargement: true })
          .webp({ quality: 80 })
          .toFile(storageFile(storagePath, true));
      } catch {
        throw new ValidationError("That file is not a valid image");
      }
    }
    return await transact(async (tx) => {
      const [row] = await tx
        .insert(attachments)
        .values({ printId, uploaderId: actor.id, filename, mime, size, storagePath, kind })
        .returning();
      const [u] = await tx.select({ name: user.name }).from(user).where(eq(user.id, actor.id));
      if (!print.isDraft) await recordEvent(tx, { printId, actorId: actor.id, type: "attachment_added", meta: { filename, kind } });
      return toDTO(row, u?.name ?? "");
    });
  } catch (e) {
    await removeStored(storagePath);
    throw e;
  }
}

export async function listAttachments(actor: Actor, printId: string): Promise<AttachmentDTO[]> {
  await loadVisible(db, actor, printId);
  const rows = await db
    .select({ a: attachments, name: user.name })
    .from(attachments)
    .innerJoin(user, eq(user.id, attachments.uploaderId))
    .where(eq(attachments.printId, printId))
    .orderBy(asc(attachments.createdAt), asc(attachments.id));
  return rows.map((r) => toDTO(r.a, r.name));
}

async function loadAttachment(actor: Actor, id: string) {
  if (!UUID_RE.test(id)) throw new NotFoundError();
  const [att] = await db.select().from(attachments).where(eq(attachments.id, id));
  if (!att) throw new NotFoundError();
  const print = await loadVisible(db, actor, att.printId);
  return { att, print };
}

/** Opens a stored file for download. Same visibility rules as the print itself. */
export async function getAttachmentStream(
  actor: Actor,
  id: string,
  variant?: "thumb",
): Promise<{ stream: Readable; filename: string; mime: string; size: number; kind: "image" | "model" }> {
  const { att } = await loadAttachment(actor, id);
  if (variant === "thumb" && att.kind !== "image") throw new NotFoundError();
  const file = storageFile(att.storagePath, variant === "thumb");
  try {
    const { size } = await stat(/* turbopackIgnore: true */ file);
    return {
      stream: createReadStream(/* turbopackIgnore: true */ file),
      filename: att.filename,
      mime: variant === "thumb" ? "image/webp" : att.mime,
      size,
      kind: att.kind,
    };
  } catch {
    throw new NotFoundError();
  }
}

export async function removeAttachment(actor: Actor, id: string): Promise<void> {
  const { att } = await loadAttachment(actor, id);
  await transact(async (tx) => {
    const print = await loadVisible(tx, actor, att.printId);
    if (!can(actor, "edit", print)) throw new ForbiddenError();
    await tx.delete(attachments).where(eq(attachments.id, id));
    if (!print.isDraft) await recordEvent(tx, { printId: att.printId, actorId: actor.id, type: "attachment_removed", meta: { filename: att.filename } });
  });
  // Reprints share files: only delete from disk when no row refers to it any more.
  const [{ n }] = await db.select({ n: count() }).from(attachments).where(and(eq(attachments.storagePath, att.storagePath)));
  if (n === 0) await removeStored(att.storagePath);
}
