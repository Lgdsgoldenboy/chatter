import "server-only";

import { cache } from "react";
import { Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase-admin";
import { isProfileImageUrl } from "@/lib/profile-images";

function validId(value: string) {
  return /^[a-zA-Z0-9_-]{1,128}$/.test(value);
}

function text(value: unknown, maximum: number) {
  return typeof value === "string" ? value.slice(0, maximum) : "";
}

function safeWebsite(value: unknown) {
  if (typeof value !== "string" || value.length > 200) return "";

  try {
    const url = new URL(value);

    return ["https:", "http:"].includes(url.protocol) &&
      !url.username &&
      !url.password
      ? url.href
      : "";
  } catch {
    return "";
  }
}

export const getPublicAuthor = cache(async (userId: string) => {
  if (!validId(userId)) return null;

  const db = getAdminDb();
  const snapshot = await db.collection("users").doc(userId).get();

  if (!snapshot.exists) {
    // Older authors may have published before saving a profile.
    const published = await db
      .collection("stories")
      .where("authorId", "==", userId)
      .where("status", "==", "published")
      .limit(1)
      .get();

    if (published.empty) return null;

    return {
      id: userId,
      displayName:
        text(published.docs[0].data().authorName, 80) || "Chatter writer",
      bio: "",
      location: "",
      website: "",
      avatarUrl: "",
      coverUrl: "",
    };
  }

  const data = snapshot.data()!;

  // Deliberately return only public fields.
  return {
    id: userId,
    displayName: text(data.displayName, 80) || "Chatter writer",
    bio: text(data.bio, 300),
    location: text(data.location, 100),
    website: safeWebsite(data.website),
    avatarUrl: isProfileImageUrl(data.avatarUrl) ? data.avatarUrl : "",
    coverUrl: isProfileImageUrl(data.coverUrl) ? data.coverUrl : "",
  };
});

export async function getAuthorStories(userId: string, after?: string) {
  if (!validId(userId)) {
    return { items: [], nextCursor: null };
  }

  const db = getAdminDb();

  let query = db
    .collection("stories")
    .where("authorId", "==", userId)
    .where("status", "==", "published")
    .orderBy("updatedAt", "desc");

  if (after) {
    if (!validId(after)) {
      return { items: [], nextCursor: null };
    }

    const cursor = await db.collection("stories").doc(after).get();
    const data = cursor.data();

    if (
      !cursor.exists ||
      data?.authorId !== userId ||
      data?.status !== "published" ||
      !(data.updatedAt instanceof Timestamp)
    ) {
      return { items: [], nextCursor: null };
    }

    query = query.startAfter(cursor);
  }

  const result = await query.limit(13).get();
  const visible = result.docs.slice(0, 12);

  return {
    items: visible.map((snapshot) => {
      const data = snapshot.data();

      return {
        id: snapshot.id,
        title: text(data.title, 160) || "Untitled story",
        category: text(data.category, 50),
        updatedAt:
          data.updatedAt instanceof Timestamp
            ? data.updatedAt.toDate().toISOString()
            : null,
      };
    }),
    nextCursor: result.docs.length > 12 ? visible[visible.length - 1].id : null,
  };
}
