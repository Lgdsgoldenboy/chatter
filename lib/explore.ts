import {
  collection,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  startAfter,
  where,
} from "firebase/firestore";
import type {
  DocumentData,
  QueryConstraint,
  QueryDocumentSnapshot,
} from "firebase/firestore";
import { getFirebaseAuth } from "@/lib/firebase";
import { normalizeTag } from "@/lib/story-tags";
import { mapStory } from "@/lib/story-queries";
import type { StoryRecord } from "@/lib/story-queries";
import type { StoryCategory } from "@/lib/stories";

export type ExploreCategory = "All" | StoryCategory;

export type ExploreCursor = QueryDocumentSnapshot<DocumentData> | null;

export type ExplorePage = {
  stories: StoryRecord[];
  cursor: ExploreCursor;
  hasMore: boolean;
};

const PAGE_SIZE = 12;

export async function fetchExplorePage(
  category: ExploreCategory,
  cursor: ExploreCursor = null,
  tag = "",
): Promise<ExplorePage> {
  const auth = getFirebaseAuth();

  await auth.authStateReady();

  const db = getFirestore(auth.app);

  const constraints: QueryConstraint[] = [where("status", "==", "published")];

  if (category !== "All") {
    constraints.push(where("category", "==", category));
  }

  if (tag) {
    constraints.push(where("tags", "array-contains", normalizeTag(tag)));
  }

  constraints.push(orderBy("updatedAt", "desc"));

  if (cursor) {
    constraints.push(startAfter(cursor));
  }

  // Fetch one extra document to check whether another page exists.
  constraints.push(limit(PAGE_SIZE + 1));

  const snapshot = await getDocs(
    query(collection(db, "stories"), ...constraints),
  );

  const visibleDocuments = snapshot.docs.slice(0, PAGE_SIZE);

  return {
    stories: visibleDocuments.map((item) => mapStory(item.id, item.data())),
    cursor:
      visibleDocuments.length > 0
        ? visibleDocuments[visibleDocuments.length - 1]
        : null,
    hasMore: snapshot.docs.length > PAGE_SIZE,
  };
}
