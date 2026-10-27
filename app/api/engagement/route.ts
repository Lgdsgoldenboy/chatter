import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { Timestamp } from "firebase-admin/firestore";
import { ApiError, apiErrorResponse, requireUserId } from "@/lib/api-auth";
import { getAdminDb } from "@/lib/firebase-admin";

export const runtime = "nodejs";

function validId(value: unknown): value is string {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
}

function notificationId(storyId: string, kind: string, id: string) {
  return createHash("sha256")
    .update(JSON.stringify([storyId, kind, id]))
    .digest("hex");
}

export async function POST(request: Request) {
  try {
    const uid = await requireUserId(request);
    const body = await request.json().catch(() => null);

    if (
      !validId(body?.storyId) ||
      !["like", "comment", "delete-comment"].includes(body?.action)
    ) {
      throw new ApiError("Invalid story action.", 400);
    }

    if (body.action === "like" && typeof body.liked !== "boolean") {
      throw new ApiError("Invalid like state.", 400);
    }

    if (body.action !== "like" && !validId(body.commentId)) {
      throw new ApiError("Invalid comment ID.", 400);
    }

    if (
      body.action === "comment" &&
      (typeof body.text !== "string" ||
        !body.text.trim() ||
        body.text.trim().length > 2000)
    ) {
      throw new ApiError(
        "Write a comment between 1 and 2,000 characters.",
        400,
      );
    }

    const db = getAdminDb();
    const storyRef = db.collection("stories").doc(body.storyId);
    const profile = await db.collection("users").doc(uid).get();
    const name =
      String(profile.data()?.displayName ?? "")
        .trim()
        .slice(0, 100) || "Chatter reader";

    await db.runTransaction(async (transaction) => {
      const story = await transaction.get(storyRef);
      const data = story.data();

      if (!data) throw new ApiError("Story not found.", 404);

      if (body.action !== "delete-comment" && data.status !== "published") {
        throw new ApiError("This story is not available.", 404);
      }

      const isLike = body.action === "like";
      const itemId = isLike ? uid : body.commentId;
      const itemRef = storyRef
        .collection(isLike ? "likes" : "comments")
        .doc(itemId);

      const existing = await transaction.get(itemRef);
      const noteRef = db
        .collection("users")
        .doc(data.authorId)
        .collection("notifications")
        .doc(notificationId(body.storyId, isLike ? "like" : "comment", itemId));

      const now = Timestamp.now();

      if (isLike) {
        if (body.liked && !existing.exists) {
          transaction.set(itemRef, { createdAt: now });

          if (data.authorId !== uid) {
            transaction.set(noteRef, {
              storyId: body.storyId,
              text: `${name} liked “${String(data.title).slice(0, 160)}”.`,
              read: false,
              createdAt: now,
            });
          }
        } else if (!body.liked && existing.exists) {
          transaction.delete(itemRef);
          transaction.delete(noteRef);
        }

        return;
      }

      if (body.action === "delete-comment") {
        if (!existing.exists) return;

        if (existing.data()?.authorId !== uid) {
          throw new ApiError("You cannot delete this comment.", 403);
        }

        transaction.delete(itemRef);
        transaction.delete(noteRef);
        return;
      }

      if (existing.exists) {
        if (
          existing.data()?.authorId !== uid ||
          existing.data()?.text !== body.text.trim()
        ) {
          throw new ApiError(
            "This comment request conflicts with an earlier one.",
            409,
          );
        }

        return;
      }

      transaction.set(itemRef, {
        authorId: uid,
        authorName: name,
        text: body.text.trim(),
        createdAt: now,
      });

      if (data.authorId !== uid) {
        transaction.set(noteRef, {
          storyId: body.storyId,
          text: `${name} commented on “${String(data.title).slice(0, 160)}”.`,
          read: false,
          createdAt: now,
        });
      }
    });

    return NextResponse.json(
      { ok: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return apiErrorResponse(error, "Story engagement failed:");
  }
}
