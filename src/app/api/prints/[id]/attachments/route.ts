import { toHttpError } from "@/server/action-result";
import { MAX_UPLOAD_BYTES } from "@/server/services/attachments";
import { receiveUpload } from "@/server/services/upload-request";
import { getActor } from "@/server/session";

export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: RouteContext<"/api/prints/[id]/attachments">) {
  const actor = await getActor();
  if (!actor) return new Response("Unauthorized", { status: 401 });
  // Honest clients announce their size; refuse early without reading the body.
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > MAX_UPLOAD_BYTES + 1024 * 1024) {
    return new Response(`Files can be at most ${MAX_UPLOAD_BYTES / 1024 / 1024} MB`, { status: 413 });
  }
  const { id } = await ctx.params;
  try {
    return Response.json(await receiveUpload(actor, id, req), { status: 201 });
  } catch (e) {
    const { status, message } = toHttpError(e);
    return new Response(message, { status });
  }
}
