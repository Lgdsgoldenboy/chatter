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

  if (!story) {
    notFound();
  }

  const description =
    storyExcerpt(story.markdown).slice(0, 160) ||
    `Read ${story.title} by ${story.authorName} on Chatter.`;

  return {
    title: story.title,
    description,
    authors: [{ name: story.authorName }],
    openGraph: {
      title: story.title,
      description,
      type: "article",
      siteName: "Chatter",
      authors: [story.authorName],
      section: story.category,
      ...(story.updatedAt ? { modifiedTime: story.updatedAt } : {}),
    },
    twitter: {
      card: "summary",
      title: story.title,
      description,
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
