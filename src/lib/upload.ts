export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

export type UploadResult = { ok: true } | { ok: false; error: string };

/** Uploads one file to a print. Never throws; failures come back as a message. */
export async function uploadFile(printId: string, file: File): Promise<UploadResult> {
  if (file.size > MAX_UPLOAD_BYTES) {
    return { ok: false, error: `Files can be at most ${MAX_UPLOAD_BYTES / 1024 / 1024} MB` };
  }
  const body = new FormData();
  body.append("file", file);
  try {
    const res = await fetch(`/api/prints/${printId}/attachments`, { method: "POST", body });
    if (res.ok) return { ok: true };
    const text = (await res.text()).trim();
    if (res.status === 413) {
      return { ok: false, error: text || `That file is too large (limit ${MAX_UPLOAD_BYTES / 1024 / 1024} MB)` };
    }
    return { ok: false, error: text || "Upload failed" };
  } catch {
    return { ok: false, error: "Upload failed. Check your connection and try again." };
  }
}

/** Uploads files one at a time. Returns one "name: reason" message per failure. */
export async function uploadFiles(printId: string, files: File[]): Promise<string[]> {
  const errors: string[] = [];
  for (const f of files) {
    const res = await uploadFile(printId, f);
    if (!res.ok) errors.push(`${f.name}: ${res.error}`);
  }
  return errors;
}
