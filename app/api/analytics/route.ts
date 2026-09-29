import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { apiErrorResponse, requireUserId } from "@/lib/api-auth";
import type {
  AnalyticsMetrics,
  AnalyticsResponse,
  AnalyticsStory,
} from "@/types/analytics";

export const runtime = "nodejs";

const STORY_LIMIT = 50;
const BATCH_SIZE = 5;

export async function GET(request: Request) {
  try {
    const userId = await requireUserId(request);
    const db = getAdminDb();

    const snapshot = await db
      .collection("stories")
      .where("authorId", "==", userId)
      .orderBy("updatedAt", "desc")
      .limit(STORY_LIMIT + 1)
      .select("title", "status", "updatedAt")
      .get();

    const documents = snapshot.docs.slice(0, STORY_LIMIT);
    const stories: AnalyticsStory[] = [];

    // Keep the number of simultaneous count requests bounded.
    for (let offset = 0; offset < documents.length; offset += BATCH_SIZE) {
      const batch = documents.slice(offset, offset + BATCH_SIZE);

      const rows = await Promise.all(
        batch.map(async (story): Promise<AnalyticsStory> => {
          const [views, likes, comments, bookmarks] = await Promise.all([
            story.ref.collection("stats").doc("views").get(),
            story.ref.collection("likes").count().get(),
            story.ref.collection("comments").count().get(),
            db
              .collectionGroup("bookmarks")
              .where("storyId", "==", story.id)
              .orderBy("createdAt", "desc")
              .count()
              .get(),
          ]);

          const data = story.data();

          return {
            id: story.id,
            title: data.title,
            status: data.status,
            views: Number(views.data()?.count ?? 0),
            likes: likes.data().count,
            comments: comments.data().count,
            bookmarks: bookmarks.data().count,
          };
        }),
      );

      stories.push(...rows);
    }

    const totals = stories.reduce<AnalyticsMetrics>(
      (sum, story) => ({
        views: sum.views + story.views,
        likes: sum.likes + story.likes,
        comments: sum.comments + story.comments,
        bookmarks: sum.bookmarks + story.bookmarks,
      }),
      { views: 0, likes: 0, comments: 0, bookmarks: 0 },
    );

    const result: AnalyticsResponse = {
      stories,
      totals,
      limited: snapshot.size > STORY_LIMIT,
    };

    return NextResponse.json(result, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return apiErrorResponse(error, "Analytics request failed:");
  }
}
