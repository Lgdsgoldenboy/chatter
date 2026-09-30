import {
  collection,
  doc,
  getDoc,
  getFirestore,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { getFirebaseAuth } from "@/lib/firebase";
import { normalizeTag, readStoryTags } from "@/lib/story-tags";

export const storyCategories = [
  "Literature",
  "Technology",
  "Culture",
  "Design",
  "Personal growth",
] as const;

export type StoryCategory = (typeof storyCategories)[number];
export type StoryStatus = "draft" | "published";

export type StoryInput = {
  title: string;
  markdown: string;
  category: StoryCategory;
  status: StoryStatus;
  tags: string[];
};

export type EditableStory = StoryInput & {
  id: string;
  authorId: string;
  authorName: string;
};

async function getStoryContext() {
  const auth = getFirebaseAuth();

  await auth.authStateReady();

  const user = auth.currentUser;

  if (!user) {
    throw new Error("Please log in before editing stories.");
  }

  return {
    user,
    db: getFirestore(auth.app),
  };
}

export async function loadOwnStory(id: string): Promise<EditableStory> {
  const { db, user } = await getStoryContext();
  const snapshot = await getDoc(doc(db, "stories", id));

  if (!snapshot.exists()) {
    throw new Error("This story could not be found.");
  }

  const data = snapshot.data();

  if (data.authorId !== user.uid) {
    throw new Error("You can only edit your own stories.");
  }

  return {
    id: snapshot.id,
    authorId: data.authorId,
    authorName: data.authorName,
    title: data.title,
    markdown: data.markdown,
    category: data.category,
    status: data.status,
    tags: readStoryTags(data.tags),
  };
}

export async function saveStory(
  id: string | null,
  input: StoryInput,
  expectedUserId?: string,
): Promise<string> {
  const { db, user } = await getStoryContext();

  if (expectedUserId && user.uid !== expectedUserId) {
    throw new Error("Your account changed. Refresh before saving.");
  }

  if (
    !Array.isArray(input.tags) ||
    input.tags.length > 5 ||
    input.tags.some((tag) => typeof tag !== "string")
  ) {
    throw new Error("Add up to five valid tags.");
  }

  const tags = [...new Set(input.tags.map(normalizeTag))];

  const title = input.title.trim();

  if (!title || title.length > 160) {
    throw new Error("Add a title between 1 and 160 characters.");
  }

  if (input.markdown.length > 100000) {
    throw new Error("Your story exceeds the editor’s character limit.");
  }

  if (input.status === "published" && !input.markdown.trim()) {
    throw new Error("Write some content before publishing.");
  }

  const content = {
    ...input,
    title,
    tags,
    updatedAt: serverTimestamp(),
  };

  if (id) {
    await updateDoc(doc(db, "stories", id), content);
    return id;
  }

  const reference = doc(collection(db, "stories"));

  await setDoc(reference, {
    ...content,
    authorId: user.uid,
    authorName: (user.displayName || "Chatter writer").slice(0, 100),
    createdAt: serverTimestamp(),
  });

  return reference.id;
}
