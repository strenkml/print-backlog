"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import type { ActionResult } from "@/server/action-result";

/** Runs a server action, toasts its error or a success message, then refreshes the page data. */
export function useRun() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<ActionResult<unknown>>, opts: { ok?: string; after?: () => void } = {}) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      if (opts.ok) toast.success(opts.ok);
      opts.after?.();
      router.refresh();
    });
  return { run, pending };
}
