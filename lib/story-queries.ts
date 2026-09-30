import {
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  Timestamp,
  where,
} from "firebase/firestore";
import type { DocumentData } from "firebase/firestore";
import { getFirebaseAuth } from "@/lib/firebase";
import { readStoryTags } from "@/lib/story-tags";
import type { EditableStory } from "@/lib/stories";

export type StoryRecord = EditableStory & {
  updatedAt: Date | null;
};

export type StoryListMode = "feed" | "mine";

export function mapStory(id: string, data: DocumentData): StoryRecord {
  return {
    id,
    authorId: data.authorId,
    authorName: data.authorName,
    title: data.title,
    markdown: data.markdown,
    category: data.category,
    status: data.status,
    tags: readStoryTags(data.tags),
    updatedAt:
      data.updatedAt instanceof Timestamp ? data.updatedAt.toDate() : null,
  };
}

async function getDatabaseContext() {
  const auth = getFirebaseAuth();

  await auth.authStateReady();

  return {
    db: getFirestore(auth.app),
    user: auth.currentUser,
  };
}

export async function fetchStories(
  mode: StoryListMode,
): Promise<StoryRecord[]> {
  const { db, user } = await getDatabaseContext();

  if (mode === "mine" && !user) {
    throw new Error("Please log in to see your stories.");
  }

  const constraint =
    mode === "mine"
      ? where("authorId", "==", user!.uid)
      : where("status", "==", "published");

  const request = query(
    collection(db, "stories"),
    constraint,
    orderBy("updatedAt", "desc"),
    limit(50),
  );

  const snapshot = await getDocs(request);

  return snapshot.docs.map((item) => mapStory(item.id, item.data()));
}

export async function fetchPublishedStory(id: string): Promise<StoryRecord> {
  const { db } = await getDatabaseContext();
  const snapshot = await getDoc(doc(db, "stories", id));

  if (!snapshot.exists()) {
    throw new Error("This story is unavailable.");
  }

  const story = mapStory(snapshot.id, snapshot.data());

  if (story.status !== "published") {
    throw new Error("This story has not been published.");
  }

  return story;
}

export { readingMinutes, storyExcerpt } from "@/lib/story-format";
