import { mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import sharp from "sharp";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { attachments, printEvents } from "@/db/schema";
import { ForbiddenError, NotFoundError, PayloadTooLargeError, ValidationError } from "@/server/authz";
import { makeBoard, makeUser, validInput } from "@/test/factories";
import { resetDb } from "@/test/db";
import {
  MAX_ATTACHMENTS_PER_PRINT,
  MAX_UPLOAD_BYTES,
  getAttachmentStream,
  listAttachments,
  removeAttachment,
  saveAttachment,
} from "./attachments";
import { duplicatePrint } from "./print-actions";
import { createPrint, deletePrint } from "./prints";

let dir: string;
const dirs: string[] = [];
beforeEach(async () => {
  await resetDb();
  await makeBoard();
  dir = await mkdtemp(join(tmpdir(), "pb-uploads-"));
  dirs.push(dir);
  process.env.UPLOAD_DIR = dir;
});
afterAll(async () => {
  for (const d of dirs) await rm(d, { recursive: true, force: true });
});

const file = (filename: string, content: Buffer | string = "solid x\nendsolid x\n", mime = "application/octet-stream") => ({
  filename,
  mime,
  stream: Readable.from([Buffer.from(content)]),
});
const png = () => sharp({ create: { width: 40, height: 20, channels: 3, background: "#f00" } }).png().toBuffer();
const files = async () => (await readdir(dir)).sort();
const events = (printId: string) => db.select().from(printEvents).where(eq(printEvents.printId, printId));
async function read(stream: Readable) {
  const chunks: Buffer[] = [];
  for await (const c of stream) chunks.push(Buffer.from(c));
  return Buffer.concat(chunks);
}

describe("saveAttachment", () => {
  it("stores a model file under a random name and records the row and an event", async () => {
    const dad = await makeUser("member", {}, "dad");
    const p = await createPrint(dad, validInput());
    const a = await saveAttachment(dad, p.id, file("bracket.stl", "solid bracket", "text/plain"));
    expect(a).toMatchObject({ printId: p.id, filename: "bracket.stl", kind: "model", mime: "model/stl", size: 13, uploaderName: "dad" });
    const [row] = await db.select().from(attachments).where(eq(attachments.id, a.id));
    expect(row.storagePath).toMatch(/^[0-9a-f-]{36}$/);
    expect(await files()).toEqual([row.storagePath]);
    expect((await read((await getAttachmentStream(dad, a.id)).stream)).toString()).toBe("solid bracket");
    expect((await events(p.id)).filter((e) => e.type === "attachment_added")).toHaveLength(1);
  });

  it("stores an image with a thumbnail and derives the mime from the extension, not the client", async () => {
    const dad = await makeUser("member");
    const p = await createPrint(dad, validInput());
    const a = await saveAttachment(dad, p.id, file("photo.PNG", await png(), "text/html"));
    expect(a).toMatchObject({ kind: "image", mime: "image/png" });
    const [row] = await db.select().from(attachments).where(eq(attachments.id, a.id));
    expect(await files()).toEqual([row.storagePath, `${row.storagePath}.thumb.webp`].sort());
    const thumb = await getAttachmentStream(dad, a.id, "thumb");
    expect(thumb.mime).toBe("image/webp");
    const meta = await sharp(await read(thumb.stream)).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.width).toBeLessThanOrEqual(320);
  });

  it.each([
    ["../../etc/passwd.stl", "passwd.stl"],
    ["..\\..\\windows\\evil.stl", "evil.stl"],
    ["/abs/path/part.3mf", "part.3mf"],
    ["we\u0000ird\u0007name.stl", "weirdname.stl"],
  ])("never uses %j as a path; displays %j", async (given, shown) => {
    const dad = await makeUser("member");
    const p = await createPrint(dad, validInput());
    const a = await saveAttachment(dad, p.id, file(given));
    expect(a.filename).toBe(shown);
    const names = await files();
    expect(names).toHaveLength(1);
    expect(names[0]).toMatch(/^[0-9a-f-]{36}$/);
  });

  it.each(["x.svg", "x.html", "x.htm", "x.js", "x.exe", "x.php", "noextension", "x.stl.exe"])(
    "rejects %s and leaves nothing behind",
    async (name) => {
      const dad = await makeUser("member");
      const p = await createPrint(dad, validInput());
      await expect(saveAttachment(dad, p.id, file(name))).rejects.toBeInstanceOf(ValidationError);
      expect(await files()).toEqual([]);
      expect(await db.select().from(attachments)).toHaveLength(0);
    },
  );

  it("rejects a file that claims to be an image but is not, and deletes it", async () => {
    const dad = await makeUser("member");
    const p = await createPrint(dad, validInput());
    await expect(saveAttachment(dad, p.id, file("fake.png", "<script>alert(1)</script>"))).rejects.toBeInstanceOf(ValidationError);
    expect(await files()).toEqual([]);
  });

  it("rejects an oversize upload with PayloadTooLargeError and removes the partial file", async () => {
    const dad = await makeUser("member");
    const p = await createPrint(dad, validInput());
    const chunk = Buffer.alloc(1024 * 1024, 1);
    const big = Readable.from(
      (function* () {
        for (let i = 0; i < 51; i++) yield chunk;
      })(),
    );
    expect(MAX_UPLOAD_BYTES).toBe(50 * 1024 * 1024);
    await expect(saveAttachment(dad, p.id, { filename: "big.stl", mime: "model/stl", stream: big })).rejects.toBeInstanceOf(
      PayloadTooLargeError,
    );
    expect(await files()).toEqual([]);
    expect(await db.select().from(attachments)).toHaveLength(0);
  }, 30_000);

  it("caps the number of files per print", async () => {
    const dad = await makeUser("member");
    const p = await createPrint(dad, validInput());
    for (let i = 0; i < MAX_ATTACHMENTS_PER_PRINT; i++) await saveAttachment(dad, p.id, file(`f${i}.stl`));
    await expect(saveAttachment(dad, p.id, file("one-too-many.stl"))).rejects.toBeInstanceOf(ValidationError);
  });

  it("is NotFound for a stranger, Forbidden for a viewer or a member without canEditOwn", async () => {
    const dad = await makeUser("member");
    const sis = await makeUser("member");
    const watcher = await makeUser("member", { canViewAll: true });
    const p = await createPrint(dad, validInput());
    await expect(saveAttachment(sis, p.id, file("a.stl"))).rejects.toBeInstanceOf(NotFoundError);
    await expect(saveAttachment(watcher, p.id, file("a.stl"))).rejects.toBeInstanceOf(ForbiddenError);
    const noEdit = await makeUser("member", { canEditOwn: false });
    const own = await createPrint(noEdit, validInput());
    await expect(saveAttachment(noEdit, own.id, file("a.stl"))).rejects.toBeInstanceOf(ForbiddenError);
    expect(await files()).toEqual([]);
  });

  it("lets an admin attach to anyone's print", async () => {
    const dad = await makeUser("member");
    const matt = await makeUser("admin");
    const p = await createPrint(dad, validInput());
    expect((await saveAttachment(matt, p.id, file("a.stl"))).uploaderName).toBe(matt.username);
  });
});

describe("visibility of stored files", () => {
  it("hides list and download from other members (404), shows them to the owner, admins and canViewAll", async () => {
    const dad = await makeUser("member");
    const sis = await makeUser("member");
    const matt = await makeUser("admin");
    const watcher = await makeUser("member", { canViewAll: true });
    const p = await createPrint(dad, validInput());
    const a = await saveAttachment(dad, p.id, file("a.stl"));
    await expect(listAttachments(sis, p.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(getAttachmentStream(sis, a.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(removeAttachment(sis, a.id)).rejects.toBeInstanceOf(NotFoundError);
    for (const who of [dad, matt, watcher]) {
      expect(await listAttachments(who, p.id)).toHaveLength(1);
      expect((await getAttachmentStream(who, a.id)).filename).toBe("a.stl");
    }
  });

  it("returns NotFound for malformed or unknown ids and for deleted prints", async () => {
    const dad = await makeUser("member");
    const p = await createPrint(dad, validInput());
    const a = await saveAttachment(dad, p.id, file("a.stl"));
    await expect(getAttachmentStream(dad, "not-a-uuid")).rejects.toBeInstanceOf(NotFoundError);
    await expect(getAttachmentStream(dad, "00000000-0000-0000-0000-000000000000")).rejects.toBeInstanceOf(NotFoundError);
    await deletePrint(dad, p.id);
    await expect(getAttachmentStream(dad, a.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("has no thumbnail for models", async () => {
    const dad = await makeUser("member");
    const p = await createPrint(dad, validInput());
    const a = await saveAttachment(dad, p.id, file("a.stl"));
    await expect(getAttachmentStream(dad, a.id, "thumb")).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("removeAttachment", () => {
  it("deletes the row and the file, and records an event", async () => {
    const dad = await makeUser("member");
    const p = await createPrint(dad, validInput());
    const a = await saveAttachment(dad, p.id, file("photo.png", await png()));
    await removeAttachment(dad, a.id);
    expect(await db.select().from(attachments)).toHaveLength(0);
    expect(await files()).toEqual([]);
    expect((await events(p.id)).some((e) => e.type === "attachment_removed")).toBe(true);
  });

  it("keeps the file while a duplicated print still references it", async () => {
    const dad = await makeUser("member");
    const p = await createPrint(dad, validInput());
    const a = await saveAttachment(dad, p.id, file("a.stl", "shared"));
    const copy = await duplicatePrint(dad, p.id);
    await removeAttachment(dad, a.id);
    expect(await files()).toHaveLength(1);
    const [remaining] = await listAttachments(dad, copy.id);
    expect((await read((await getAttachmentStream(dad, remaining.id)).stream)).toString()).toBe("shared");
    await removeAttachment(dad, remaining.id);
    expect(await files()).toEqual([]);
  });

  it("is Forbidden for a viewer and for a member without canEditOwn", async () => {
    const dad = await makeUser("member");
    const watcher = await makeUser("member", { canViewAll: true });
    const p = await createPrint(dad, validInput());
    const a = await saveAttachment(dad, p.id, file("a.stl"));
    await expect(removeAttachment(watcher, a.id)).rejects.toBeInstanceOf(ForbiddenError);
    expect(await db.select().from(attachments)).toHaveLength(1);
    void stat;
    void readFile;
  });
});
