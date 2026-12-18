import { ArchiveList } from "@/components/board/archive-list";
import { Toolbar } from "@/components/board/toolbar";
import { parseBoardFilters } from "@/lib/board-filters";
import { getFilterOptions } from "@/server/services/lookups";
import { listBoard } from "@/server/services/prints";
import { requireActor } from "@/server/session";

export default async function ArchivePage({ searchParams }: PageProps<"/archive">) {
  const actor = await requireActor();
  const filters = { ...parseBoardFilters(await searchParams), archivedOnly: true };
  const [{ columns }, options] = await Promise.all([listBoard(actor, filters), getFilterOptions(actor)]);
  const items = columns.flatMap((c) => c.cards.map((card) => ({ card, columnName: c.name })));
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Archive</h1>
      <Toolbar options={options} canCreate={false} />
      <ArchiveList items={items} showRequester={actor.role === "admin" || actor.permissions.canViewAll} canRestore={actor.role === "admin"} />
    </div>
  );
}
