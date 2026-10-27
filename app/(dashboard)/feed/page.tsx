import type { Metadata } from "next";
import StoryList from "@/features/stories/story-list";
import FeedStatuses from "@/features/profile/feed-statuses";

export const metadata: Metadata = {
  title: "Your feed",
  robots: { index: false, follow: false },
};

export default function FeedPage() {
  return (
    <>
      <FeedStatuses />
      <StoryList mode="feed" />
    </>
  );
}
