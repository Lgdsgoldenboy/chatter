import { ImageResponse } from "next/og";
import ShareCard from "@/components/share-card";
import { getPublicStory } from "@/lib/server-stories";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const storyId = new URL(request.url).searchParams.get("story");

  const story = storyId ? await getPublicStory(storyId) : null;

  if (storyId && !story) {
    return new Response("Story not found.", {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  }

  return new ImageResponse(
    ShareCard({
      title: story?.title,
      author: story?.authorName,
      category: story?.category,
    }),
    {
      width: 1200,
      height: 630,
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}
