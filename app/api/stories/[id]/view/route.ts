import { NextResponse } from "next/server";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase-admin";
import { ApiError, apiErrorResponse, requireUserId } from "@/lib/api-auth";

export const runtime = "nodejs";

const VIEW_INTERVAL_MS = 30 * 60 * 1000;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const userId = await requireUserId(request);
    const { id } = await context.params;

    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) {
      throw new ApiError("Invalid story.", 400);
    }

    const db = getAdminDb();
    const storyRef = db.collection("stories").doc(id);
    const readerRef = storyRef.collection("viewReaders").doc(userId);
    const totalsRef = storyRef.collection("stats").doc("views");

    const counted = await db.runTransaction(async (transaction) => {
      const story = await transaction.get(storyRef);

      if (!story.exists || story.data()?.status !== "published") {
        throw new ApiError("Story unavailable.", 404);
      }

      if (story.data()?.authorId === userId) {
        return false;
      }

      const reader = await transaction.get(readerRef);
      const previous = reader.data()?.lastViewedAt;

      const now = Timestamp.now();

      if (
        previous instanceof Timestamp &&
        now.toMillis() - previous.toMillis() < VIEW_INTERVAL_MS
      ) {
        return false;
      }

      transaction.set(readerRef, { lastViewedAt: now });

      transaction.set(
        totalsRef,
        {
          count: FieldValue.increment(1),
          updatedAt: now,
        },
        { merge: true },
      );

      return true;
    });

    return NextResponse.json(
      { counted },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return apiErrorResponse(error, "View recording failed:");
  }
}
