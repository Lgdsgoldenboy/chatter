import type { Metadata } from "next";
import StoryList from "@/features/stories/story-list";

export const metadata: Metadata = {
  title: "My stories",
  robots: { index: false, follow: false },
};

export default function MyStoriesPage() {
  return <StoryList mode="mine" />;
}
