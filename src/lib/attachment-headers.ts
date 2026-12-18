const SAFE_RASTER = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);

export type AttachmentFileInfo = { filename: string; mime: string; kind: "image" | "model"; size: number };

/** RFC 5987 percent-encoding for filename*. */
const encodeRfc5987 = (s: string) =>
  encodeURIComponent(s).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/**
 * Response headers for serving a stored file. Only known-safe raster images are shown inline;
 * everything else is a forced download with a neutral type, nosniff and a sandboxing CSP.
 */
export function attachmentHeaders(a: AttachmentFileInfo): Record<string, string> {
  const inline = a.kind === "image" && SAFE_RASTER.has(a.mime);
  const asciiName = a.filename.replace(/[^\x20-\x7e]|["\\]/g, "_");
  return {
    "Content-Type": inline ? a.mime : "application/octet-stream",
    "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${asciiName}"; filename*=UTF-8''${encodeRfc5987(a.filename)}`,
    "Content-Length": String(a.size),
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
    "Cache-Control": "private, max-age=300",
  };
}
