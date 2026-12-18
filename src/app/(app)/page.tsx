import { Board } from "@/components/board/board";
import { Toolbar } from "@/components/board/toolbar";
import { localDateString } from "@/lib/format";
import { parseBoardFilters } from "@/lib/board-filters";
import { can } from "@/server/authz";
import { requireActor } from "@/server/session";
import { getFilterOptions } from "@/server/services/lookups";
import { sweepOnLoad } from "@/server/services/archive-sweep";
import { listBoard } from "@/server/services/prints";

export default async function BoardPage({ searchParams }: PageProps<"/">) {
  const actor = await requireActor();
  const filters = parseBoardFilters(await searchParams);
  await sweepOnLoad(); // never throws; at most once a minute
  const [{ columns }, options] = await Promise.all([listBoard(actor, filters), getFilterOptions(actor)]);
  const labelsById = Object.fromEntries(options.labels.map((l) => [l.id, { name: l.name, color: l.color }]));

  return (
    <>
      <Toolbar options={options} canCreate={can(actor, "create")} />
      <Board
        columns={columns}
        canMove={actor.role === "admin" || actor.permissions.canMove}
        showRequester={actor.role === "admin" || actor.permissions.canViewAll}
        today={localDateString(new Date())}
        labelsById={labelsById}
      />
    </>
  );
}
