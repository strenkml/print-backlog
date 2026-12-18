import { type IncomingMessage, type Server, createServer } from "node:http";

export type NtfyRequest = {
  method: string;
  url: string;
  headers: IncomingMessage["headers"];
  body: Record<string, unknown>;
};

export type NtfyMock = {
  url: string;
  requests: NtfyRequest[];
  /** "ok" answers 200; a number answers that status; "hang" never answers. */
  respond: "ok" | number | "hang";
  waitFor(count: number, timeoutMs?: number): Promise<void>;
  close(): Promise<void>;
};

export async function startNtfyMock(): Promise<NtfyMock> {
  const requests: NtfyRequest[] = [];
  const sockets = new Set<import("node:net").Socket>();
  const mock: NtfyMock = {
    url: "",
    requests,
    respond: "ok",
    async waitFor(count, timeoutMs = 3000) {
      const start = Date.now();
      while (requests.length < count) {
        if (Date.now() - start > timeoutMs) throw new Error(`expected ${count} ntfy requests, got ${requests.length}`);
        await new Promise((r) => setTimeout(r, 10));
      }
    },
    close: () =>
      new Promise((resolve) => {
        for (const s of sockets) s.destroy();
        server.close(() => resolve());
      }),
  };
  const server: Server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      let body: Record<string, unknown> = {};
      try {
        body = JSON.parse(raw || "{}");
      } catch {
        /* leave empty */
      }
      requests.push({ method: req.method ?? "", url: req.url ?? "", headers: req.headers, body });
      if (mock.respond === "hang") return;
      res.statusCode = mock.respond === "ok" ? 200 : mock.respond;
      res.end("{}");
    });
  });
  server.on("connection", (s) => {
    sockets.add(s);
    s.on("close", () => sockets.delete(s));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const addr = server.address() as import("node:net").AddressInfo;
  mock.url = `http://127.0.0.1:${addr.port}`;
  return mock;
}
