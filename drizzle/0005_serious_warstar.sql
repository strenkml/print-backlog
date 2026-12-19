ALTER TABLE "board_columns" ADD COLUMN "starts_here" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
UPDATE "board_columns" SET "starts_here" = true WHERE "id" = coalesce(
	(SELECT "id" FROM "board_columns" WHERE lower(trim("name")) = 'ready' ORDER BY "position" LIMIT 1),
	(SELECT "id" FROM "board_columns" ORDER BY "position" LIMIT 1)
);
