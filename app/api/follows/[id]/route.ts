import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase-admin";
import { ApiError, apiErrorResponse, requireUserId } from "@/lib/api-auth";
import { getPublicAuthor } from "@/lib/server-authors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = {
  params: Promise<{ id: string }>;
};

function validateId(id: string) {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) {
    throw new ApiError("Invalid author.", 400);
  }
}

async function relationship(authorId: string, viewerId: string | null) {
  const db = getAdminDb();
  const author = db.collection("users").doc(authorId);

  const [followers, following] = await Promise.all([
    author.collection("followers").count().get(),
    author.collection("following").count().get(),
  ]);

  let isFollowing = false;
  let followsYou = false;

  if (viewerId && viewerId !== authorId) {
    const [outgoing, incoming] = await Promise.all([
      db.doc(`users/${viewerId}/following/${authorId}`).get(),
      db.doc(`users/${authorId}/following/${viewerId}`).get(),
    ]);

    isFollowing = outgoing.exists;
    followsYou = incoming.exists;
  }

  return {
    followers: followers.data().count,
    following: following.data().count,
    isFollowing,
    followsYou,
    isFriend: isFollowing && followsYou,
    isSelf: viewerId === authorId,
  };
}

export async function GET(request: Request, context: Context) {
  try {
    const { id } = await context.params;
    validateId(id);

    const viewerId = request.headers.has("authorization")
      ? await requireUserId(request)
      : null;

    // A signed-in user can view their own counts before saving a profile.
    if (viewerId !== id && !(await getPublicAuthor(id))) {
      throw new ApiError("Author not found.", 404);
    }

    return NextResponse.json(await relationship(id, viewerId), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return apiErrorResponse(error, "Load follow relationship");
  }
}

export async function POST(request: Request, context: Context) {
  try {
    const viewerId = await requireUserId(request);
    const { id } = await context.params;
    validateId(id);

    if (viewerId === id) {
      throw new ApiError("You cannot follow yourself.", 400);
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
      !("following" in body) ||
      typeof body.following !== "boolean"
    ) {
      throw new ApiError("Choose follow or unfollow.", 400);
    }

    const shouldFollow = body.following;

    // Allow removing an old relationship even if the author no longer exists.
    if (shouldFollow && !(await getPublicAuthor(id))) {
      throw new ApiError("Author not found.", 404);
    }

    const db = getAdminDb();
    const outgoing = db.doc(`users/${viewerId}/following/${id}`);
    const incoming = db.doc(`users/${id}/followers/${viewerId}`);

    await db.runTransaction(async (transaction) => {
      const [outgoingSnapshot, incomingSnapshot] = await Promise.all([
        transaction.get(outgoing),
        transaction.get(incoming),
      ]);

      if (!shouldFollow) {
        transaction.delete(outgoing);
        transaction.delete(incoming);
        return;
      }

      // Repeated follow requests do not create duplicate relationships.
      if (!outgoingSnapshot.exists) {
        transaction.set(outgoing, {
          userId: id,
          createdAt: FieldValue.serverTimestamp(),
        });
      }

      if (!incomingSnapshot.exists) {
        transaction.set(incoming, {
          userId: viewerId,
          createdAt: FieldValue.serverTimestamp(),
        });
      }
    });

    return NextResponse.json(
      { ok: true, following: shouldFollow },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return apiErrorResponse(error, "Update follow relationship");
  }
}
