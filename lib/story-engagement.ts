import {
  collection,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  Timestamp,
} from "firebase/firestore";
import { authenticatedRequest } from "@/lib/inbox-client";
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

async function engagementAction(body: Record<string, unknown>) {
  await authenticatedRequest("/api/engagement", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function setStoryLiked(storyId: string, shouldLike: boolean) {
  await engagementAction({
    action: "like",
    storyId,
    liked: shouldLike,
  });
}

export async function postComment(storyId: string, value: string) {
  await engagementAction({
    action: "comment",
    storyId,
    commentId: crypto.randomUUID(),
    text: value,
  });
}

export async function deleteComment(storyId: string, commentId: string) {
  await engagementAction({
    action: "delete-comment",
    storyId,
    commentId,
  });
}
