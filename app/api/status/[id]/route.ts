import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase-admin";
import { ApiError, apiErrorResponse, requireUserId } from "@/lib/api-auth";
import { statusMediaDelivery, verifyStatusMedia } from "@/lib/status-media";
import type { StoredStatusMedia } from "@/lib/status-media";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = {
  params: Promise<{ id: string }>;
};

const STATUS_DURATION = 24 * 60 * 60 * 1000;

function validateId(id: string) {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) {
    throw new ApiError("Invalid user.", 400);
  }
}

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function GET(request: Request, context: Context) {
  try {
    const viewerId = await requireUserId(request);
    const { id: authorId } = await context.params;
    validateId(authorId);

    const db = getAdminDb();
    const isOwner = viewerId === authorId;
    let isFriend = false;

    if (!isOwner) {
      const [following, followsBack, blockedByViewer, blockedByAuthor] =
        await Promise.all([
          db.doc(`users/${viewerId}/following/${authorId}`).get(),
          db.doc(`users/${authorId}/following/${viewerId}`).get(),
          db.doc(`users/${viewerId}/blockedUsers/${authorId}`).get(),
          db.doc(`users/${authorId}/blockedUsers/${viewerId}`).get(),
        ]);

      // Do not disclose statuses to non-followers or blocked users.
      if (
        !following.exists ||
        blockedByViewer.exists ||
        blockedByAuthor.exists
      ) {
        return json({ items: [] });
      }

      isFriend = followsBack.exists;
    }

    const snapshot = await db
      .collection("users")
      .doc(authorId)
      .collection("statuses")
      .where("expiresAt", ">", Timestamp.now())
      .orderBy("expiresAt", "desc")
      .limit(50)
      .get();

    // Check again after the query in case a status expired during it.
    const now = Date.now();
    const views =
      !isOwner && snapshot.docs.length
        ? await db.getAll(
            ...snapshot.docs.map((document) =>
              document.ref.collection("views").doc(viewerId),
            ),
          )
        : [];

    const items = snapshot.docs.flatMap((document, index) => {
      const data = document.data();

      if (
        !!data.deletedAt ||
        !(data.createdAt instanceof Timestamp) ||
        !(data.expiresAt instanceof Timestamp) ||
        data.expiresAt.toMillis() <= now ||
        typeof data.text !== "string" ||
        !["followers", "friends"].includes(data.audience)
      ) {
        return [];
      }

      if (!isOwner && data.audience === "friends" && !isFriend) {
        return [];
      }

      const storedMedia = data.media as StoredStatusMedia | null | undefined;

      return [
        {
          id: document.id,
          authorId,
          text: data.text,
          audience: data.audience,
          createdAt: data.createdAt.toDate().toISOString(),
          expiresAt: data.expiresAt.toDate().toISOString(),
          isOwner,
          seen: isOwner ? false : views[index].exists,
          media: storedMedia
            ? statusMediaDelivery(storedMedia, data.expiresAt.toMillis())
            : null,
        },
      ];
    });

    return json({ items });
  } catch (error) {
    return apiErrorResponse(error, "Load statuses");
  }
}

export async function POST(request: Request, context: Context) {
  try {
    const userId = await requireUserId(request);
    const { id } = await context.params;
    validateId(id);

    if (userId !== id) {
      throw new ApiError("You can only publish your own status.", 403);
    }

    let body: unknown;

    try {
      body = await request.json();
    } catch {
      throw new ApiError("Invalid request.", 400);
    }

    if (
      typeof body !== "object" ||
      body === null ||
      !("text" in body) ||
      typeof body.text !== "string" ||
      !("audience" in body) ||
      (body.audience !== "followers" && body.audience !== "friends") ||
      !("requestId" in body) ||
      typeof body.requestId !== "string" ||
      !/^[a-zA-Z0-9_-]{20,80}$/.test(body.requestId)
    ) {
      throw new ApiError("Invalid status details.", 400);
    }

    const text = body.text.trim();
    const audience = body.audience;
    const requestId = body.requestId;
    const media = await verifyStatusMedia(
      userId,
      "media" in body ? body.media : null,
    );

    if (text.length > 700 || (!text && !media)) {
      throw new ApiError(
        "Add a photo, video, or text of up to 700 characters.",
        400,
      );
    }

    const db = getAdminDb();
    const statusRef = db.doc(`users/${userId}/statuses/${requestId}`);
    const limitRef = db.doc(`statusLimits/${userId}`);
    const mediaRef = media
      ? db
          .collection("statusMediaLifecycle")
          .doc(createHash("sha256").update(media.publicId).digest("hex"))
      : null;

    await db.runTransaction(async (transaction) => {
      const [existing, usage, mediaSnapshot] = await Promise.all([
        transaction.get(statusRef),
        transaction.get(limitRef),
        mediaRef ? transaction.get(mediaRef) : Promise.resolve(null),
      ]);

      // A retry with the same ID must not publish another status.
      if (existing.exists) {
        const previous = existing.data();

        const previousMedia = previous?.media ?? null;
        const sameMedia =
          previousMedia?.publicId === media?.publicId &&
          previousMedia?.kind === media?.kind;

        if (
          previous?.text !== text ||
          previous?.audience !== audience ||
          !sameMedia
        ) {
          throw new ApiError("This request ID has already been used.", 409);
        }

        return;
      }

      if (media && mediaSnapshot?.exists) {
        const lifecycle = mediaSnapshot.data();

        if (
          lifecycle?.ownerId !== userId ||
          lifecycle?.publicId !== media.publicId ||
          lifecycle?.kind !== media.kind
        ) {
          throw new ApiError("Invalid attachment ownership.", 403);
        }

        if (lifecycle.state !== "active") {
          throw new ApiError(
            "This attachment is being removed or has expired. Select the file again to upload a new copy.",
            409,
          );
        }
      }

      const now = Date.now();
      const day = new Date(now).toISOString().slice(0, 10);
      const previousUsage = usage.data();
      const count =
        previousUsage?.day === day && Number.isInteger(previousUsage.count)
          ? previousUsage.count
          : 0;

      if (count >= 20) {
        throw new ApiError(
          "You can publish up to 20 statuses per day. Try again tomorrow.",
          429,
        );
      }

      if (media && mediaRef) {
        transaction.set(
          mediaRef,
          {
            ownerId: userId,
            publicId: media.publicId,
            kind: media.kind,
            state: "active",
            updatedAt: Timestamp.fromMillis(now),
          },
          { merge: true },
        );
      }

      transaction.set(statusRef, {
        authorId: userId,
        text,
        audience,
        media,
        createdAt: Timestamp.fromMillis(now),
        expiresAt: Timestamp.fromMillis(now + STATUS_DURATION),
      });

      transaction.set(limitRef, {
        day,
        count: count + 1,
      });
    });

    return json({ ok: true, id: requestId });
  } catch (error) {
    return apiErrorResponse(error, "Publish status");
  }
}

export async function DELETE(request: Request, context: Context) {
  try {
    const userId = await requireUserId(request);
    const { id } = await context.params;
    validateId(id);

    if (userId !== id) {
      throw new ApiError("You can only delete your own status.", 403);
    }

    const statusId = new URL(request.url).searchParams.get("statusId");

    if (!statusId || !/^[a-zA-Z0-9_-]{20,80}$/.test(statusId)) {
      throw new ApiError("Invalid status.", 400);
    }

    const db = getAdminDb();
    const reference = db.doc(`users/${userId}/statuses/${statusId}`);

    await db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(reference);

      if (!snapshot.exists) return;

      const data = snapshot.data();

      if (data?.authorId !== userId) {
        throw new ApiError("You cannot delete this status.", 403);
      }

      if (data.deletedAt instanceof Timestamp) return;

      const now = Timestamp.now();
      const expiresAt =
        data.expiresAt instanceof Timestamp &&
        data.expiresAt.toMillis() < now.toMillis()
          ? data.expiresAt
          : now;

      transaction.update(reference, {
        deletedAt: now,
        expiresAt,
      });
    });

    return json({ ok: true });
  } catch (error) {
    return apiErrorResponse(error, "Delete status");
  }
}
