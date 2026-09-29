import type { Metadata } from "next";
import StoryEditor from "@/features/stories/story-editor";

export const metadata: Metadata = {
  title: "Edit story",
  robots: { index: false, follow: false },
};

export default async function EditStoryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return <StoryEditor key={id} storyId={id} />;
}
