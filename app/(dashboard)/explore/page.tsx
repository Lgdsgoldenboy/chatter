import type { Metadata } from "next";
import ExploreStories from "@/features/stories/explore-stories";

export const metadata: Metadata = {
  title: "Explore stories",
  robots: { index: false, follow: false },
};

export default function ExplorePage() {
  return <ExploreStories />;
}
