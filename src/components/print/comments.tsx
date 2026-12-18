"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { addCommentAction, editCommentAction } from "@/app/(app)/actions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { formatDateTime } from "@/lib/format";
import type { CommentDTO } from "@/server/services/comments";

function CommentItem({ comment, printId, mine }: { comment: CommentDTO; printId: string; mine: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(comment.body);
  const [pending, start] = useTransition();

  return (
    <li className="rounded-md border border-zinc-200 bg-white p-3 text-sm">
      <div className="mb-1 flex items-baseline gap-2 text-xs text-zinc-500">
        <span className="font-medium text-zinc-800">{comment.authorName}</span>
        <time dateTime={comment.createdAt}>{formatDateTime(comment.createdAt)}</time>
        {comment.editedAt && <span>(edited)</span>}
        {mine && !editing && (
          <button type="button" className="ml-auto underline" onClick={() => setEditing(true)}>
            Edit
          </button>
        )}
      </div>
      {editing ? (
        <div className="space-y-2">
          <Textarea aria-label="Edit comment" rows={3} value={text} onChange={(e) => setText(e.target.value)} />
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const res = await editCommentAction(printId, comment.id, text);
                  if (!res.ok) {
                    toast.error(res.error);
                    return;
                  }
                  setEditing(false);
                  router.refresh();
                })
              }
            >
              Save
            </Button>
            <Button size="sm" variant="ghost" onClick={() => { setText(comment.body); setEditing(false); }}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <p className="whitespace-pre-wrap break-words">{comment.body}</p>
      )}
    </li>
  );
}

export function CommentsSection({
  printId,
  comments,
  currentUserId,
  canComment,
  needsInfo,
}: {
  printId: string;
  comments: CommentDTO[];
  currentUserId: string;
  canComment: boolean;
  needsInfo: boolean;
}) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [pending, start] = useTransition();

  return (
    <section aria-label="Comments" className="space-y-3">
      <h2 className="text-sm font-semibold">Comments</h2>
      {comments.length === 0 && <p className="text-sm text-zinc-500">No comments yet.</p>}
      <ul className="space-y-2">
        {comments.map((c) => (
          <CommentItem key={c.id} comment={c} printId={printId} mine={c.authorId === currentUserId} />
        ))}
      </ul>
      {canComment && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const res = await addCommentAction(printId, body);
              if (!res.ok) {
                    toast.error(res.error);
                    return;
                  }
              setBody("");
              router.refresh();
            });
          }}
        >
          <Textarea
            aria-label="Add a comment"
            placeholder={needsInfo ? "Reply to answer the question…" : "Add a comment…"}
            rows={3}
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
          <Button size="sm" type="submit" disabled={pending || !body.trim()}>
            Comment
          </Button>
        </form>
      )}
    </section>
  );
}
