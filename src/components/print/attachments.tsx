"use client";

import { Download, Paperclip, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { removeAttachmentAction } from "@/app/(app)/actions";
import { Button } from "@/components/ui/button";
import { uploadFiles } from "@/lib/upload";
import type { AttachmentDTO } from "@/server/services/attachments";

const formatSize = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

function RemoveButton({ printId, attachment }: { printId: string; attachment: AttachmentDTO }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [pending, start] = useTransition();
  if (!confirm) {
    return (
      <Button type="button" variant="ghost" size="icon" className="size-6 text-zinc-500" aria-label={`Remove ${attachment.filename}`} onClick={() => setConfirm(true)}>
        <Trash2 className="size-3.5" />
      </Button>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs">
      <Button
        type="button"
        size="sm"
        variant="destructive"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await removeAttachmentAction(printId, attachment.id);
            if (!res.ok) {
              toast.error(res.error);
              return;
            }
            router.refresh();
          })
        }
      >
        Remove anyway
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={() => setConfirm(false)}>
        Cancel
      </Button>
    </span>
  );
}

export function AttachmentsSection({ printId, attachments, canEdit }: { printId: string; attachments: AttachmentDTO[]; canEdit: boolean }) {
  const router = useRouter();
  const [uploading, setUploading] = useState(false);
  const images = attachments.filter((a) => a.kind === "image");
  const models = attachments.filter((a) => a.kind === "model");

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (picked.length === 0) return;
    setUploading(true);
    const failures = await uploadFiles(printId, picked);
    setUploading(false);
    if (failures.length > 0) toast.error(failures.join("; "));
    router.refresh();
  }

  return (
    <section aria-label="Files" className="space-y-3">
      <h2 className="flex items-center gap-1.5 text-sm font-semibold">
        <Paperclip className="size-4" /> Files
      </h2>
      {attachments.length === 0 && <p className="text-sm text-zinc-500">No files yet.</p>}

      {images.length > 0 && (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {images.map((a) => (
            <li key={a.id} className="space-y-1">
              <a href={`/api/attachments/${a.id}`} target="_blank" rel="noopener noreferrer" className="block" aria-label={a.filename}>
                {/* eslint-disable-next-line @next/next/no-img-element -- authenticated endpoint; the image optimizer cannot fetch it */}
                <img src={`/api/attachments/${a.id}?variant=thumb`} alt={a.filename} loading="lazy" className="h-28 w-full rounded border border-zinc-200 object-cover" />
              </a>
              {canEdit && <RemoveButton printId={printId} attachment={a} />}
            </li>
          ))}
        </ul>
      )}

      {models.length > 0 && (
        <ul className="space-y-1 text-sm">
          {models.map((a) => (
            <li key={a.id} className="flex items-center gap-2">
              <a href={`/api/attachments/${a.id}`} download={a.filename} className="inline-flex items-center gap-1 text-blue-700 hover:underline">
                <Download className="size-3.5" /> {a.filename}
              </a>
              <span className="text-xs text-zinc-500">{formatSize(a.size)}</span>
              {canEdit && <RemoveButton printId={printId} attachment={a} />}
            </li>
          ))}
        </ul>
      )}

      {canEdit && (
        <div>
          <input aria-label="Add files" type="file" multiple disabled={uploading} accept=".png,.jpg,.jpeg,.webp,.gif,.stl,.3mf,.step,.stp,.obj,.f3d" className="block text-sm" onChange={onPick} />
          {uploading && <p className="mt-1 text-xs text-zinc-500">Uploading…</p>}
        </div>
      )}
    </section>
  );
}
