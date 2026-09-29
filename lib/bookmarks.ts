import { FirebaseError } from "firebase/app";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { getFirebaseAuth } from "@/lib/firebase";
import { mapStory } from "@/lib/story-queries";
import type { StoryRecord } from "@/lib/story-queries";

export type SavedStory = {
  id: string;
  story: StoryRecord | null;
};

async function bookmarkContext() {
  const auth = getFirebaseAuth();

  await auth.authStateReady();

  if (!auth.currentUser) {
    throw new Error("Please log in to manage your bookmarks.");
  }

  return {
    db: getFirestore(auth.app),
    userId: auth.currentUser.uid,
  };
}

export async function addBookmark(storyId: string) {
  const { db, userId } = await bookmarkContext();

  await setDoc(doc(db, "users", userId, "bookmarks", storyId), {
    storyId,
    createdAt: serverTimestamp(),
  });
}

export async function removeBookmark(storyId: string) {
  const { db, userId } = await bookmarkContext();

  await deleteDoc(doc(db, "users", userId, "bookmarks", storyId));
}

export async function fetchBookmarks(): Promise<SavedStory[]> {
  const { db, userId } = await bookmarkContext();

  const request = query(
    collection(db, "users", userId, "bookmarks"),
    orderBy("createdAt", "desc"),
    limit(50),
  );

  const snapshot = await getDocs(request);

  return Promise.all(
    snapshot.docs.map(async (bookmark): Promise<SavedStory> => {
      try {
        const storySnapshot = await getDoc(doc(db, "stories", bookmark.id));

        if (
          !storySnapshot.exists() ||
          storySnapshot.data().status !== "published"
        ) {
          return { id: bookmark.id, story: null };
        }

        return {
          id: bookmark.id,
          story: mapStory(storySnapshot.id, storySnapshot.data()),
        };
      } catch (error) {
        // An unpublished or deleted story may no longer be readable.
        // Keep its bookmark visible so the reader can remove it.
        if (
          error instanceof FirebaseError &&
          error.code === "permission-denied"
        ) {
          return { id: bookmark.id, story: null };
        }

        throw error;
      }
    }),
  );
}
