import type { Metadata } from "next";
import StoryList from "@/features/stories/story-list";

export const metadata: Metadata = {
  title: "Your feed",
  robots: { index: false, follow: false },
};

export default function FeedPage() {
  return <StoryList mode="feed" />;
}
