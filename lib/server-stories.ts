import "server-only";

import { cache } from "react";
import { Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase-admin";
import { readStoryTags } from "@/lib/story-tags";

export type PublicStory = {
  id: string;
  title: string;
  markdown: string;
  authorId: string;
  authorName: string;
  category: string;
  tags: string[];
  updatedAt: string | null;
};

export const getPublicStory = cache(
  async (id: string): Promise<PublicStory | null> => {
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) {
      return null;
    }

    const snapshot = await getAdminDb().collection("stories").doc(id).get();

    if (!snapshot.exists) {
      return null;
    }

    const data = snapshot.data();

    if (!data || data.status !== "published") {
      return null;
    }

    if (typeof data.title !== "string" || typeof data.markdown !== "string") {
      throw new Error("The published story has invalid content.");
    }

    return {
      id: snapshot.id,
      title: data.title,
      markdown: data.markdown,
      authorId: typeof data.authorId === "string" ? data.authorId : "",
      authorName:
        typeof data.authorName === "string"
          ? data.authorName
          : "Chatter writer",
      category: typeof data.category === "string" ? data.category : "Stories",
      tags: readStoryTags(data.tags),
      updatedAt:
        data.updatedAt instanceof Timestamp
          ? data.updatedAt.toDate().toISOString()
          : null,
    };
  },
);
