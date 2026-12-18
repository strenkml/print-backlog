/**
 * A tiny stand-in for an ntfy server. The app POSTs JSON to "/"; tests read what arrived
 * with GET /__requests and clear it with DELETE /__requests.
 */
import { createServer } from "node:http";

type Received = { method: string; url: string; body: Record<string, unknown> };
const received: Received[] = [];
const port = Number(process.env.E2E_NTFY_PORT ?? 3299);

createServer((req, res) => {
  if (req.url === "/__requests") {
    if (req.method === "DELETE") received.length = 0;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(received));
    return;
  }
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    let body: Record<string, unknown> = {};
    try {
      body = JSON.parse(raw || "{}");
    } catch {
      /* keep empty */
    }
    received.push({ method: req.method ?? "", url: req.url ?? "", body });
    res.end("{}");
  });
}).listen(port, "127.0.0.1", () => console.log(`ntfy mock on ${port}`));
