import type { Metadata } from "next";
import StoryEditor from "@/features/stories/story-editor";

export const metadata: Metadata = {
  title: "Write a story",
  robots: { index: false, follow: false },
};

export default function WritePage() {
  return <StoryEditor />;
}
