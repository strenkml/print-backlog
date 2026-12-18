import { Readable } from "node:stream";
import { attachmentHeaders } from "@/lib/attachment-headers";
import { toHttpError } from "@/server/action-result";
import { getAttachmentStream } from "@/server/services/attachments";
import { getActor } from "@/server/session";

export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: RouteContext<"/api/attachments/[id]">) {
  const actor = await getActor();
  if (!actor) return new Response("Unauthorized", { status: 401 });
  const { id } = await ctx.params;
  const variant = new URL(req.url).searchParams.get("variant") === "thumb" ? "thumb" : undefined;
  try {
    const file = await getAttachmentStream(actor, id, variant);
    return new Response(Readable.toWeb(file.stream) as ReadableStream, { headers: attachmentHeaders(file) });
  } catch (e) {
    const { status, message } = toHttpError(e);
    return new Response(message, { status });
  }
}
