import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { ApiError, apiErrorResponse, requireUserId } from "@/lib/api-auth";
import { getAdminDb } from "@/lib/firebase-admin";
export const runtime = "nodejs";
function iso(value: unknown): string | null {
  if (
    value &&
    typeof value === "object" &&
    "toDate" in value &&
    typeof value.toDate === "function"
  ) {
    const date = value.toDate();
    if (date instanceof Date && Number.isFinite(date.getTime()))
      return date.toISOString();
  }
  return null;
}
export async function GET(request: Request) {
  try {
    const uid = await requireUserId(request);
    const peer = new URL(request.url).searchParams.get("with");
    if (peer && (!/^[a-zA-Z0-9_-]{1,128}$/.test(peer) || peer === uid))
      throw new ApiError("Invalid conversation.", 400);
    const db = getAdminDb();
    const conversations = await db
      .collection("conversations")
      .where("members", "array-contains", uid)
      .orderBy("updatedAt", "desc")
      .limit(50)
      .get();
    const ids = new Set<string>();
    const updated: Record<string, string | null> = {};
    for (const doc of conversations.docs) {
      const data = doc.data();
      if (
        !Array.isArray(data.members) ||
        data.members.length !== 2 ||
        !data.members.includes(uid)
      )
        continue;
      const id = data.members.find(
        (value: unknown) => typeof value === "string" && value !== uid,
      );
      if (typeof id === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(id)) {
        ids.add(id);
        updated[id] = iso(data.updatedAt);
      }
    }
    if (peer) ids.add(peer);
    const people: Record<
      string,
      { name: string; avatarUrl: string; updatedAt: string | null }
    > = {};
    if (ids.size) {
      const profiles = await db.getAll(
        ...Array.from(ids, (id) => db.doc(`users/${id}`)),
      );
      for (const profile of profiles) {
        const data = profile.data();
        const avatar = data?.avatarUrl;
        people[profile.id] = {
          name:
            typeof data?.displayName === "string"
              ? data.displayName.slice(0, 80)
              : "Reader",
          avatarUrl:
            typeof avatar === "string" &&
            /^https:\/\/res\.cloudinary\.com\//.test(avatar)
              ? avatar
              : "",
          updatedAt: updated[profile.id] ?? null,
        };
      }
    }
    const times: Record<string, string | null> = {};
    if (peer) {
      const id = createHash("sha256")
        .update(JSON.stringify([uid, peer].sort()))
        .digest("hex");
      const ref = db.doc(`conversations/${id}`);
      const conversation = (await ref.get()).data();
      if (conversation) {
        if (
          !Array.isArray(conversation.members) ||
          conversation.members.length !== 2 ||
          !conversation.members.includes(uid) ||
          !conversation.members.includes(peer)
        )
          throw new ApiError("Conversation unavailable.", 403);
        const messages = await ref
          .collection("messages")
          .orderBy("createdAt", "desc")
          .limit(50)
          .get();
        for (const message of messages.docs)
          times[message.id] = iso(message.data().createdAt);
      }
    }
    return NextResponse.json(
      { people, times },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return apiErrorResponse(error, "Inbox presentation failed:");
  }
}
