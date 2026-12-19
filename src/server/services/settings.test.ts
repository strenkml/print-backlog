import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings, user } from "@/db/schema";
import { seedBase } from "@/db/seed";
import { ForbiddenError, ValidationError } from "@/server/authz";
import { makeUser } from "@/test/factories";
import { type NtfyMock, startNtfyMock } from "@/test/ntfy-mock";
import { resetDb } from "@/test/db";
import { getAppSettings, getMyNotifySettings, sendTestNtfy, updateAppSettings, updateMyNotifyPrefs } from "./settings";

let mock: NtfyMock;
beforeAll(async () => {
  mock = await startNtfyMock();
});
afterAll(async () => {
  await mock.close();
});
beforeEach(async () => {
  await resetDb();
  await seedBase(db);
  mock.requests.length = 0;
  mock.respond = "ok";
});

describe("app settings", () => {
  it("is admin-only to read and write", async () => {
    const dad = await makeUser("member");
    await expect(getAppSettings(dad)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(updateAppSettings(dad, { archiveAfterDays: 3, ntfyServerUrl: null, ntfyToken: null })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("saves, trims and normalises blanks to null", async () => {
    const matt = await makeUser("admin");
    await updateAppSettings(matt, { archiveAfterDays: 30, ntfyServerUrl: " https://ntfy.example.com/ ", ntfyToken: "  " });
    expect(await getAppSettings(matt)).toEqual({ archiveAfterDays: 30, ntfyServerUrl: "https://ntfy.example.com", hasNtfyToken: false });
  });

  it("never returns the token, only whether one is set", async () => {
    const matt = await makeUser("admin");
    await updateAppSettings(matt, { archiveAfterDays: 14, ntfyServerUrl: null, ntfyToken: "tk_secret" });
    const s = await getAppSettings(matt);
    expect(s.hasNtfyToken).toBe(true);
    expect(JSON.stringify(s)).not.toContain("tk_secret");
  });

  it("keeps the stored token when the field is left undefined", async () => {
    const matt = await makeUser("admin");
    await updateAppSettings(matt, { archiveAfterDays: 14, ntfyServerUrl: null, ntfyToken: "tk_secret" });
    await updateAppSettings(matt, { archiveAfterDays: 20, ntfyServerUrl: null });
    const [row] = await db.select().from(appSettings);
    expect(row).toMatchObject({ archiveAfterDays: 20, ntfyToken: "tk_secret" });
    await updateAppSettings(matt, { archiveAfterDays: 20, ntfyServerUrl: null, ntfyToken: null });
    expect((await db.select().from(appSettings))[0].ntfyToken).toBeNull();
  });

  it.each([0, -1, 1.5, Number.NaN, 4000])("rejects archiveAfterDays %s", async (days) => {
    const matt = await makeUser("admin");
    await expect(updateAppSettings(matt, { archiveAfterDays: days, ntfyServerUrl: null, ntfyToken: null })).rejects.toBeInstanceOf(ValidationError);
  });

  it.each(["ntfy.example.com", "ftp://x", "javascript:alert(1)"])("rejects ntfy server %s", async (url) => {
    const matt = await makeUser("admin");
    await expect(updateAppSettings(matt, { archiveAfterDays: 14, ntfyServerUrl: url, ntfyToken: null })).rejects.toBeInstanceOf(ValidationError);
  });
});

describe("my notify prefs", () => {
  it("turns push on with a generated print-backlog-{username}-{random} topic, for the caller only", async () => {
    const dad = await makeUser("member", {}, "Dad.Smith");
    const sis = await makeUser("member");
    await updateMyNotifyPrefs(dad, { ntfyEnabled: true, prefs: { commented: false, moved: true } });
    const mine = await getMyNotifySettings(dad);
    expect(mine.ntfyTopic).toMatch(/^print-backlog-dadsmith-[0-9a-f]{16}$/);
    expect(mine.prefs).toEqual({ commented: false, moved: true });
    expect(await getMyNotifySettings(sis)).toEqual({ ntfyTopic: null, prefs: {}, priorities: {} });
  });

  it("keeps the same topic when saved again while on", async () => {
    const dad = await makeUser("member");
    await updateMyNotifyPrefs(dad, { ntfyEnabled: true, prefs: {} });
    const first = (await getMyNotifySettings(dad)).ntfyTopic;
    await updateMyNotifyPrefs(dad, { ntfyEnabled: true, prefs: { moved: false } });
    expect((await getMyNotifySettings(dad)).ntfyTopic).toBe(first);
  });

  it("saves priority choices, drops bad ones, and keeps them when none are sent", async () => {
    const dad = await makeUser("member");
    await updateMyNotifyPrefs(dad, {
      ntfyEnabled: true,
      prefs: {},
      priorities: { commented: 5, moved: 9, bogus: 2, deleted: 1 } as never,
    });
    expect((await getMyNotifySettings(dad)).priorities).toEqual({ commented: 5, deleted: 1 });
    await updateMyNotifyPrefs(dad, { ntfyEnabled: true, prefs: {} });
    expect((await getMyNotifySettings(dad)).priorities).toEqual({ commented: 5, deleted: 1 });
    await updateMyNotifyPrefs(dad, { ntfyEnabled: true, prefs: {}, priorities: {} });
    expect((await getMyNotifySettings(dad)).priorities).toEqual({});
  });

  it("clears the topic when turned off and drops unknown event types", async () => {
    const dad = await makeUser("member");
    await updateMyNotifyPrefs(dad, { ntfyEnabled: true, prefs: {} });
    await updateMyNotifyPrefs(dad, { ntfyEnabled: false, prefs: { bogus: false, deleted: false } as never });
    expect(await getMyNotifySettings(dad)).toEqual({ ntfyTopic: null, prefs: { deleted: false }, priorities: {} });
  });
});

describe("sendTestNtfy", () => {
  async function setup() {
    await db.update(appSettings).set({ ntfyServerUrl: mock.url });
    const dad = await makeUser("member");
    await db.update(user).set({ ntfyTopic: "dad-prints" }).where(eq(user.id, dad.id));
    return dad;
  }

  it("publishes a test message to the caller's topic and says so", async () => {
    const dad = await setup();
    expect(await sendTestNtfy(dad)).toEqual({ ok: true });
    expect(mock.requests).toHaveLength(1);
    expect(mock.requests[0].body).toMatchObject({ topic: "dad-prints", title: expect.stringMatching(/test/i) });
  });

  it("explains when no topic is set", async () => {
    await db.update(appSettings).set({ ntfyServerUrl: mock.url });
    const dad = await makeUser("member");
    const res = await sendTestNtfy(dad);
    expect(res).toMatchObject({ ok: false, error: expect.stringMatching(/topic/i) });
    expect(mock.requests).toHaveLength(0);
  });

  it("explains when no server is configured", async () => {
    const prev = process.env.NTFY_SERVER_URL;
    delete process.env.NTFY_SERVER_URL;
    const dad = await makeUser("member");
    await db.update(user).set({ ntfyTopic: "dad-prints" }).where(eq(user.id, dad.id));
    expect(await sendTestNtfy(dad)).toMatchObject({ ok: false, error: expect.stringMatching(/server/i) });
    if (prev !== undefined) process.env.NTFY_SERVER_URL = prev;
  });

  it("reports a server error instead of pretending it worked", async () => {
    const dad = await setup();
    mock.respond = 500;
    expect(await sendTestNtfy(dad)).toMatchObject({ ok: false, error: expect.stringContaining("500") });
  });
});
