import { NextResponse } from "next/server";
import { FieldPath, Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase-admin";
import { ApiError, apiErrorResponse, requireUserId } from "@/lib/api-auth";
import { getPublicAuthor } from "@/lib/server-authors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const viewerId = await requireUserId(request);
    const params = new URL(request.url).searchParams;
    const after = params.get("after");
    const ownOnly = params.get("own") === "true";

    if (after && !/^[a-zA-Z0-9_-]{1,128}$/.test(after)) {
      throw new ApiError("Invalid page cursor.", 400);
    }

    const db = getAdminDb();
    let authorIds: string[] = [viewerId];
    let nextCursor: string | null = null;

    if (!ownOnly) {
      let query = db
        .collection("users")
        .doc(viewerId)
        .collection("following")
        .orderBy(FieldPath.documentId());

      if (after) query = query.startAfter(after);

      const following = await query.limit(21).get();
      const visible = following.docs.slice(0, 20);

      authorIds = [viewerId, ...visible.map((document) => document.id)];

      nextCursor =
        following.docs.length > 20 ? visible[visible.length - 1].id : null;
    }

    const summaries = await Promise.all(
      [...new Set(authorIds)].map(async (authorId) => {
        const isOwner = authorId === viewerId;
        let isFriend = false;

        if (!isOwner) {
          const [following, reverse, blocked, blockedByAuthor] =
            await Promise.all([
              db.doc(`users/${viewerId}/following/${authorId}`).get(),
              db.doc(`users/${authorId}/following/${viewerId}`).get(),
              db.doc(`users/${viewerId}/blockedUsers/${authorId}`).get(),
              db.doc(`users/${authorId}/blockedUsers/${viewerId}`).get(),
            ]);

          if (!following.exists || blocked.exists || blockedByAuthor.exists) {
            return null;
          }

          isFriend = reverse.exists;
        }

        const [author, statuses] = await Promise.all([
          getPublicAuthor(authorId),
          db
            .collection("users")
            .doc(authorId)
            .collection("statuses")
            .where("expiresAt", ">", Timestamp.now())
            .orderBy("expiresAt", "desc")
            .limit(50)
            .get(),
        ]);

        const now = Date.now();

        const accessible = statuses.docs.filter((document) => {
          const data = document.data();

          if (
            !(data.createdAt instanceof Timestamp) ||
            !(data.expiresAt instanceof Timestamp) ||
            data.expiresAt.toMillis() <= now ||
            typeof data.text !== "string" ||
            !["followers", "friends"].includes(data.audience)
          ) {
            return false;
          }

          if (!isOwner && data.audience === "friends" && !isFriend) {
            return false;
          }

          return !data.deletedAt;
        });

        const views =
          !isOwner && accessible.length
            ? await db.getAll(
                ...accessible.map((document) =>
                  document.ref.collection("views").doc(viewerId),
                ),
              )
            : [];
        const moments = accessible
          .map((document, index) => {
            const data = document.data();
            return {
              id: document.id,
              createdAt: data.createdAt.toDate().toISOString(),
              expiresAt: data.expiresAt.toDate().toISOString(),
              seen: isOwner ? false : views[index].exists,
            };
          })
          .filter((moment) => Date.parse(moment.expiresAt) > Date.now());
        const expiresAt = moments.map((moment) => moment.expiresAt);

        if (!isOwner && (!author || expiresAt.length === 0)) {
          return null;
        }

        return {
          id: authorId,
          name: author?.displayName || "You",
          avatarUrl: author?.avatarUrl || "",
          isOwner,
          expiresAt,
          statuses: moments,
        };
      }),
    );

    return NextResponse.json(
      {
        items: summaries.filter((item) => item !== null),
        nextCursor,
      },
      {
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (error) {
    return apiErrorResponse(error, "Load feed statuses");
  }
}
