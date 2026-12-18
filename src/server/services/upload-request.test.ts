import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, ValidationError } from "@/server/authz";
import { makeBoard, makeUser, validInput } from "@/test/factories";
import { resetDb } from "@/test/db";
import { createPrint } from "./prints";
import { receiveUpload } from "./upload-request";

const dirs: string[] = [];
beforeEach(async () => {
  await resetDb();
  await makeBoard();
  const dir = await mkdtemp(join(tmpdir(), "pb-up-"));
  dirs.push(dir);
  process.env.UPLOAD_DIR = dir;
});
afterAll(async () => {
  for (const d of dirs) await rm(d, { recursive: true, force: true });
});

const post = (form: FormData) => new Request("http://localhost/api/x", { method: "POST", body: form });

describe("receiveUpload", () => {
  it("saves the file part of a multipart request", async () => {
    const dad = await makeUser("member");
    const p = await createPrint(dad, validInput());
    const form = new FormData();
    form.append("file", new Blob(["solid x"], { type: "model/stl" }), "part.stl");
    const a = await receiveUpload(dad, p.id, post(form));
    expect(a).toMatchObject({ filename: "part.stl", kind: "model", size: 7 });
  });

  it("rejects a request with no file", async () => {
    const dad = await makeUser("member");
    const p = await createPrint(dad, validInput());
    const form = new FormData();
    form.append("note", "hello");
    await expect(receiveUpload(dad, p.id, post(form))).rejects.toBeInstanceOf(ValidationError);
  });

  it("rejects a non-multipart body", async () => {
    const dad = await makeUser("member");
    const p = await createPrint(dad, validInput());
    const req = new Request("http://localhost/api/x", { method: "POST", body: "hi", headers: { "content-type": "text/plain" } });
    await expect(receiveUpload(dad, p.id, req)).rejects.toBeInstanceOf(ValidationError);
  });

  it("surfaces permission errors even though the body was not consumed", async () => {
    const dad = await makeUser("member", { canEditOwn: false });
    const p = await createPrint(dad, validInput());
    const form = new FormData();
    form.append("file", new Blob(["x".repeat(200_000)]), "part.stl");
    await expect(receiveUpload(dad, p.id, post(form))).rejects.toBeInstanceOf(ForbiddenError);
  });
});
