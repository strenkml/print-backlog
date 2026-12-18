import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, user } from "@/db/schema";
import { seedBase } from "@/db/seed";
import { makeUser } from "@/test/factories";
import { type NtfyMock, startNtfyMock } from "@/test/ntfy-mock";
import { resetDb } from "@/test/db";
import { sendNtfy } from "./ntfy";

let mock: NtfyMock;
beforeAll(async () => {
  mock = await startNtfyMock();
});
afterAll(async () => {
  await mock.close();
});

let uid: string;
beforeEach(async () => {
  await resetDb();
  await seedBase(db);
  mock.requests.length = 0;
  mock.respond = "ok";
  await db.update(appSettings).set({ ntfyServerUrl: mock.url, ntfyToken: null });
  const dad = await makeUser("member");
  uid = dad.id;
  await db.update(user).set({ ntfyTopic: "dad-prints" }).where(eq(user.id, uid));
});
afterEach(() => {
  mock.respond = "ok";
});

const msg = { title: "Matt moved Hook", body: "Hook is now Printing", click: "http://localhost:3000/prints/1" };

describe("sendNtfy", () => {
  it("publishes JSON to the server with the user's topic, title, click, tags and priority", async () => {
    await sendNtfy(uid, { ...msg, priority: 4, tags: ["printer", "tada"] });
    await mock.waitFor(1);
    const r = mock.requests[0];
    expect(r.method).toBe("POST");
    expect(r.body).toMatchObject({
      topic: "dad-prints",
      title: "Matt moved Hook",
      message: "Hook is now Printing",
      click: "http://localhost:3000/prints/1",
      tags: ["printer", "tada"],
      priority: 4,
    });
    expect(r.headers.authorization).toBeUndefined();
  });

  it("sends a bearer token when configured and survives non-ASCII titles", async () => {
    await db.update(appSettings).set({ ntfyToken: "tk_secret" });
    await sendNtfy(uid, { ...msg, title: "Schönes Teil — 🖨️ fertig" });
    await mock.waitFor(1);
    expect(mock.requests[0].headers.authorization).toBe("Bearer tk_secret");
    expect(mock.requests[0].body.title).toBe("Schönes Teil — 🖨️ fertig");
  });

  it("sends nothing when the user has no topic or no server is configured", async () => {
    await db.update(user).set({ ntfyTopic: null }).where(eq(user.id, uid));
    await sendNtfy(uid, msg);
    await db.update(user).set({ ntfyTopic: "dad-prints" }).where(eq(user.id, uid));
    await db.update(appSettings).set({ ntfyServerUrl: null });
    await sendNtfy(uid, msg);
    await new Promise((r) => setTimeout(r, 100));
    expect(mock.requests).toHaveLength(0);
  });

  it("resolves without throwing when the server answers 500", async () => {
    mock.respond = 500;
    await expect(sendNtfy(uid, msg)).resolves.toBeUndefined();
    expect(mock.requests).toHaveLength(1);
  });

  it("resolves without throwing when the server is unreachable", async () => {
    await db.update(appSettings).set({ ntfyServerUrl: "http://127.0.0.1:1" });
    await expect(sendNtfy(uid, msg)).resolves.toBeUndefined();
  });

  it("gives up on a hanging server in under 4 seconds", async () => {
    mock.respond = "hang";
    const t0 = Date.now();
    await sendNtfy(uid, msg);
    expect(Date.now() - t0).toBeLessThan(4000);
  }, 8000);
});
