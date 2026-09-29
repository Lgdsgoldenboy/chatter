import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
} from "firebase/firestore";
import { getFirebaseAuth } from "@/lib/firebase";

export type StoryComment = {
  id: string;
  authorId: string;
  authorName: string;
  text: string;
  createdAt: Date | null;
};

export type StoryEngagement = {
  userId: string | null;
  liked: boolean;
  likes: number;
  commentCount: number;
  comments: StoryComment[];
};

async function getContext() {
  const auth = getFirebaseAuth();

  await auth.authStateReady();

  return {
    db: getFirestore(auth.app),
    user: auth.currentUser,
  };
}

export async function loadEngagement(
  storyId: string,
): Promise<StoryEngagement> {
  const { db, user } = await getContext();

  const likesRef = collection(db, "stories", storyId, "likes");
  const commentsRef = collection(db, "stories", storyId, "comments");

  const [likes, commentCount, comments, ownLike] = await Promise.all([
    getCountFromServer(likesRef),
    getCountFromServer(commentsRef),
    getDocs(query(commentsRef, orderBy("createdAt", "desc"), limit(50))),
    user ? getDoc(doc(likesRef, user.uid)) : Promise.resolve(null),
  ]);

  return {
    userId: user?.uid ?? null,
    liked: ownLike?.exists() ?? false,
    likes: likes.data().count,
    commentCount: commentCount.data().count,
    comments: comments.docs.map((item) => {
      const data = item.data();

      return {
        id: item.id,
        authorId: data.authorId,
        authorName: data.authorName,
        text: data.text,
        createdAt:
          data.createdAt instanceof Timestamp ? data.createdAt.toDate() : null,
      };
    }),
  };
}

export async function setStoryLiked(storyId: string, shouldLike: boolean) {
  const { db, user } = await getContext();

  if (!user) {
    throw new Error("Please log in to like a story.");
  }

  const reference = doc(db, "stories", storyId, "likes", user.uid);

  // Repeated requests for the same state do not create extra likes.
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(reference);

    if (shouldLike && !snapshot.exists()) {
      transaction.set(reference, {
        createdAt: serverTimestamp(),
      });
    }

    if (!shouldLike && snapshot.exists()) {
      transaction.delete(reference);
    }
  });
}

export async function postComment(storyId: string, value: string) {
  const { db, user } = await getContext();

  if (!user) {
    throw new Error("Please log in to comment.");
  }

  const text = value.trim();

  if (!text || text.length > 2000) {
    throw new Error("Write a comment between 1 and 2,000 characters.");
  }

  await addDoc(collection(db, "stories", storyId, "comments"), {
    authorId: user.uid,
    authorName: (user.displayName?.trim() || "Chatter reader").slice(0, 100),
    text,
    createdAt: serverTimestamp(),
  });
}

export async function deleteComment(storyId: string, commentId: string) {
  const { db, user } = await getContext();

  if (!user) {
    throw new Error("Please log in to delete your comment.");
  }

  // Firestore rules verify that this user owns the comment.
  await deleteDoc(doc(db, "stories", storyId, "comments", commentId));
}
