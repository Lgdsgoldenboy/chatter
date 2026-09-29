import type { Metadata } from "next";
import BookmarksList from "@/features/stories/bookmarks-list";

export const metadata: Metadata = {
  title: "Bookmarks",
  robots: { index: false, follow: false },
};

export default function BookmarksPage() {
  return <BookmarksList />;
}
