import { Readable } from "node:stream";
import busboy from "busboy";
import { type Actor, ValidationError } from "@/server/authz";
import { type AttachmentDTO, saveAttachment } from "./attachments";

/** Reads the first file part of a multipart request and stores it. Permissions are checked before any bytes are read. */
export function receiveUpload(actor: Actor, printId: string, req: Request): Promise<AttachmentDTO> {
  const contentType = req.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("multipart/form-data") || !req.body) {
    return Promise.reject(new ValidationError("Expected a file upload"));
  }

  return new Promise<AttachmentDTO>((resolve, reject) => {
    const bb = busboy({ headers: { "content-type": contentType }, limits: { files: 1, fields: 10, parts: 20 } });
    const source = Readable.fromWeb(req.body as never);
    let saved: Promise<AttachmentDTO> | null = null;

    bb.on("file", (_field, stream, info) => {
      if (saved) return void stream.resume();
      saved = saveAttachment(actor, printId, { filename: info.filename ?? "file", mime: info.mimeType, stream });
      saved.then(resolve, (e) => {
        stream.resume();
        source.destroy(); // stop reading a body we are going to refuse
        reject(e);
      });
    });
    bb.on("close", () => {
      if (!saved) reject(new ValidationError("No file in the upload"));
    });
    bb.on("error", reject);
    source.on("error", reject);
    source.pipe(bb);
  });
}
