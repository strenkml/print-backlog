import Link from "next/link";
import { DraftList } from "@/components/drafts/draft-list";
import { listDrafts } from "@/server/services/prints";
import { requireActor } from "@/server/session";

export default async function DraftsPage() {
  const actor = await requireActor();
  const drafts = await listDrafts(actor);
  const admin = actor.role === "admin";
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div>
        <Link href="/" className="text-sm text-zinc-500 hover:underline">
          ← Board
        </Link>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">Drafts</h1>
        <p className="text-sm text-zinc-500">Saved but not filed. Drafts stay off the board and nobody is notified until you publish them.</p>
      </div>
      <DraftList items={drafts.map((d) => ({ ...d, updatedAt: d.updatedAt.toISOString() }))} showOwner={admin} />
    </div>
  );
}
