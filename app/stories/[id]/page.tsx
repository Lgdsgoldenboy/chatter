import type { Metadata } from "next";
import { notFound } from "next/navigation";
import SiteHeader from "@/components/layout/site-header";
import StoryReader from "@/features/stories/story-reader";
import { getPublicStory } from "@/lib/server-stories";
import { storyExcerpt } from "@/lib/story-format";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type StoryPageProps = {
  params: Promise<{ id: string }>;
};

export async function generateMetadata({
  params,
}: StoryPageProps): Promise<Metadata> {
  const { id } = await params;
  const story = await getPublicStory(id);

  if (!story) notFound();

  const description =
    storyExcerpt(story.markdown).slice(0, 160) ||
    `Read ${story.title} by ${story.authorName} on Chatter.`;

  const storyPath = `/stories/${encodeURIComponent(story.id)}`;

  const imageQuery = new URLSearchParams({
    story: story.id,
    v: story.updatedAt || "1",
  });

  const imagePath = `/api/og?${imageQuery.toString()}`;
  const imageAlt = `${story.title} — by ${story.authorName}`;

  return {
    title: story.title,
    description,
    authors: [{ name: story.authorName }],
    alternates: {
      canonical: storyPath,
    },
    openGraph: {
      title: story.title,
      description,
      url: storyPath,
      type: "article",
      siteName: "Chatter",
      authors: [story.authorName],
      section: story.category,
      images: [
        {
          url: imagePath,
          width: 1200,
          height: 630,
          type: "image/png",
          alt: imageAlt,
        },
      ],
      ...(story.updatedAt ? { modifiedTime: story.updatedAt } : {}),
    },
    twitter: {
      card: "summary_large_image",
      title: story.title,
      description,
      images: [
        {
          url: imagePath,
          alt: imageAlt,
        },
      ],
    },
  };
}

export default async function StoryPage({ params }: StoryPageProps) {
  const { id } = await params;
  const story = await getPublicStory(id);

  if (!story) {
    notFound();
  }

  return (
    <>
      <SiteHeader />
      <StoryReader story={story} />
    </>
  );
}
