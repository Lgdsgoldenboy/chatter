import { NextResponse } from "next/server";
import {
  FieldPath,
  Timestamp,
  type Transaction,
} from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase-admin";
import { ApiError, apiErrorResponse, requireUserId } from "@/lib/api-auth";
import {
  canAccessStatus,
  parseStatusComment,
  MAX_STATUS_COMMENTS,
  MAX_COMMENTS_PER_PERSON,
  MAX_REPLY_DEPTH,
} from "@/lib/status-activity";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string; statusId: string }> };
const json = (data: unknown) =>
  NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });

async function access(
  transaction: Transaction,
  uid: string,
  authorId: string,
  statusId: string,
) {
  if (
    !/^[a-zA-Z0-9_-]{1,128}$/.test(authorId) ||
    !/^[a-zA-Z0-9_-]{20,80}$/.test(statusId)
  )
    throw new ApiError("Invalid status.", 400);
  const db = getAdminDb();
  const ref = db.doc(`users/${authorId}/statuses/${statusId}`);
  const owner = uid === authorId;
  const [status, following, back, blocked, blockedBack] = await Promise.all([
    transaction.get(ref),
    owner
      ? null
      : transaction.get(db.doc(`users/${uid}/following/${authorId}`)),
    owner
      ? null
      : transaction.get(db.doc(`users/${authorId}/following/${uid}`)),
    owner
      ? null
      : transaction.get(db.doc(`users/${uid}/blockedUsers/${authorId}`)),
    owner
      ? null
      : transaction.get(db.doc(`users/${authorId}/blockedUsers/${uid}`)),
  ]);
  const data = status.data();
  const expiresAt =
    data?.expiresAt instanceof Timestamp ? data.expiresAt.toMillis() : 0;
  if (
    !data ||
    data.authorId !== authorId ||
    !canAccessStatus({
      owner,
      following: !!following?.exists,
      followsBack: !!back?.exists,
      blocked: !!blocked?.exists || !!blockedBack?.exists,
      audience: data.audience,
      expiresAt,
      deleted: !!data.deletedAt,
    })
  )
    throw new ApiError(
      "This status has expired or is no longer available to you.",
      404,
    );
  return { ref, data, owner, expiresAt };
}
function checkExpiry(expiresAt: number) {
  if (expiresAt <= Date.now())
    throw new ApiError("This status has expired.", 410);
}
function count(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : 0;
}

export async function GET(request: Request, context: Context) {
  try {
    const uid = await requireUserId(request);
    const { id, statusId } = await context.params;
    const cursor = new URL(request.url).searchParams.get("cursor");
    if (cursor && !/^[a-zA-Z0-9_-]{1,128}$/.test(cursor))
      throw new ApiError("Invalid page.", 400);
    const result = await getAdminDb().runTransaction(async (transaction) => {
      const { ref, data, owner, expiresAt } = await access(
        transaction,
        uid,
        id,
        statusId,
      );
      const comments = await transaction.get(
        ref
          .collection("comments")
          .orderBy("createdAt")
          .limit(MAX_STATUS_COMMENTS),
      );
      let viewers: { id: string; name: string; viewedAt: string }[] = [];
      let nextCursor: string | null = null;
      if (owner) {
        let query = ref
          .collection("views")
          .orderBy(FieldPath.documentId())
          .limit(51);
        if (cursor) query = query.startAfter(cursor);
        const page = await transaction.get(query);
        viewers = page.docs.slice(0, 50).map((doc) => ({
          id: doc.id,
          name: doc.data().name || "Reader",
          viewedAt: doc.data().viewedAt.toDate().toISOString(),
        }));
        if (page.size > 50) nextCursor = viewers.at(-1)!.id;
      }
      checkExpiry(expiresAt);
      return {
        comments: comments.docs.map((doc) => {
          const c = doc.data();
          return {
            id: doc.id,
            userId: c.userId,
            name: c.name,
            text: c.text,
            parentId: c.parentId,
            depth: c.depth,
            createdAt: c.createdAt.toDate().toISOString(),
          };
        }),
        viewers,
        nextCursor,
        viewCount: owner ? count(data.viewCount) : null,
      };
    });
    return json(result);
  } catch (error) {
    return apiErrorResponse(error, "Load status activity");
  }
}

export async function POST(request: Request, context: Context) {
  try {
    const uid = await requireUserId(request);
    const { id, statusId } = await context.params;
    // Reject oversized bodies before parsing. The stream limit also covers chunked requests.
    const reader = request.body?.getReader();
    if (!reader) throw new ApiError("Invalid request.", 400);
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        size += part.value.byteLength;
        if (size > 8192) {
          await reader.cancel();
          throw new ApiError("Request is too large.", 413);
        }
        chunks.push(part.value);
      }
    } finally {
      reader.releaseLock();
    }
    let body;
    try {
      body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      throw new ApiError("Invalid request.", 400);
    }
    if (!body || !["view", "comment"].includes(body.action))
      throw new ApiError("Invalid action.", 400);
    let comment: ReturnType<typeof parseStatusComment> | null = null;
    if (body.action === "comment") {
      try {
        comment = parseStatusComment(body);
      } catch (error) {
        throw new ApiError(
          error instanceof Error ? error.message : "Invalid comment.",
          400,
        );
      }
    }
    await getAdminDb().runTransaction(async (transaction) => {
      const { ref, data, owner, expiresAt } = await access(
        transaction,
        uid,
        id,
        statusId,
      );
      if (!comment && owner) return;
      const profile = await transaction.get(getAdminDb().doc(`users/${uid}`));
      const rawName = profile.data()?.displayName;
      const name =
        typeof rawName === "string" && rawName.trim()
          ? rawName.trim().slice(0, 100)
          : "Reader";
      if (!comment) {
        const viewRef = ref.collection("views").doc(uid);
        const existing = await transaction.get(viewRef);
        checkExpiry(expiresAt);
        if (existing.exists) return;
        transaction.create(viewRef, { name, viewedAt: Timestamp.now() });
        transaction.update(ref, { viewCount: count(data.viewCount) + 1 });
        return;
      }
      const commentRef = ref.collection("comments").doc(comment.requestId);
      const usageRef = ref.collection("commentLimits").doc(uid);
      const [existing, usage, parent] = await Promise.all([
        transaction.get(commentRef),
        transaction.get(usageRef),
        comment.parentId
          ? transaction.get(ref.collection("comments").doc(comment.parentId))
          : null,
      ]);
      checkExpiry(expiresAt);
      if (existing.exists) {
        const old = existing.data()!;
        if (
          old.userId !== uid ||
          old.text !== comment.text ||
          old.parentId !== comment.parentId
        )
          throw new ApiError("This comment ID has already been used.", 409);
        return;
      }
      if (comment.parentId && !parent?.exists)
        throw new ApiError("That comment is no longer available.", 404);
      const depth = parent ? count(parent.data()?.depth) + 1 : 0;
      if (depth > MAX_REPLY_DEPTH)
        throw new ApiError(
          "Start a new comment to continue this discussion.",
          400,
        );
      const used = count(usage.data()?.count);
      if (
        used >= MAX_COMMENTS_PER_PERSON ||
        count(data.commentCount) >= MAX_STATUS_COMMENTS
      )
        throw new ApiError(
          "This status has reached its comment allowance.",
          429,
        );
      const last = usage.data()?.lastAt;
      if (last instanceof Timestamp && Date.now() - last.toMillis() < 3000)
        throw new ApiError("Please wait a moment before replying again.", 429);
      const now = Timestamp.now();
      transaction.create(commentRef, {
        userId: uid,
        name,
        text: comment.text,
        parentId: comment.parentId,
        depth,
        createdAt: now,
      });
      transaction.set(usageRef, { count: used + 1, lastAt: now });
      transaction.update(ref, { commentCount: count(data.commentCount) + 1 });
    });
    return json({ ok: true });
  } catch (error) {
    return apiErrorResponse(error, "Update status activity");
  }
}
