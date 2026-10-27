import { NextResponse } from "next/server";
import { FieldPath } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase-admin";
import { ApiError, apiErrorResponse, requireUserId } from "@/lib/api-auth";
import { getPublicAuthor } from "@/lib/server-authors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const userId = await requireUserId(request);
    const after = new URL(request.url).searchParams.get("after");

    if (after && !/^[a-zA-Z0-9_-]{1,128}$/.test(after)) {
      throw new ApiError("Invalid page cursor.", 400);
    }

    let query = getAdminDb()
      .collection("users")
      .doc(userId)
      .collection("following")
      .orderBy(FieldPath.documentId());

    if (after) {
      query = query.startAfter(after);
    }

    const snapshot = await query.limit(21).get();
    const visible = snapshot.docs.slice(0, 20);

    const authors = await Promise.all(
      visible.map((document) => getPublicAuthor(document.id)),
    );

    return NextResponse.json(
      {
        items: authors.flatMap((author) =>
          author
            ? [
                {
                  id: author.id,
                  displayName: author.displayName,
                },
              ]
            : [],
        ),
        nextCursor:
          snapshot.docs.length > 20 ? visible[visible.length - 1].id : null,
      },
      {
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (error) {
    return apiErrorResponse(error, "Load followed authors");
  }
}
