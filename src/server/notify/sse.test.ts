import { describe, expect, it } from "vitest";
import { bus } from "./bus";
import { createEventStream } from "./sse";
import type { NotificationDTO } from "./types";

const dto = (id: string): NotificationDTO => ({
  id,
  eventId: "e" + id,
  printId: "p1",
  printTitle: "Hook",
  type: "created",
  actorName: "Dad",
  summary: "Dad added Hook",
  createdAt: new Date().toISOString(),
  readAt: null,
});

async function readChunk(reader: ReadableStreamDefaultReader<Uint8Array>) {
  const { value } = await reader.read();
  return new TextDecoder().decode(value);
}

describe("createEventStream", () => {
  it("streams the subscriber's notifications as SSE data frames", async () => {
    const ac = new AbortController();
    const reader = createEventStream("a", ac.signal).getReader();
    expect(await readChunk(reader)).toContain("retry:"); // preamble
    bus.emit("a", dto("1"));
    const chunk = await readChunk(reader);
    expect(chunk.startsWith("data: ")).toBe(true);
    expect(JSON.parse(chunk.slice(6)).id).toBe("1");
    ac.abort();
  });

  it("never delivers another user's notification", async () => {
    const acA = new AbortController();
    const acB = new AbortController();
    const a = createEventStream("a", acA.signal).getReader();
    const b = createEventStream("b", acB.signal).getReader();
    await readChunk(a);
    await readChunk(b);
    bus.emit("a", dto("secret"));
    expect(JSON.parse((await readChunk(a)).slice(6)).id).toBe("secret");
    bus.emit("b", dto("mine"));
    expect(JSON.parse((await readChunk(b)).slice(6)).id).toBe("mine");
    acA.abort();
    acB.abort();
  });

  it("unsubscribes when the client disconnects", async () => {
    const ac = new AbortController();
    const reader = createEventStream("c", ac.signal).getReader();
    await readChunk(reader);
    expect(bus.listenerCount("c")).toBe(1);
    ac.abort();
    expect(bus.listenerCount("c")).toBe(0);
  });
});
