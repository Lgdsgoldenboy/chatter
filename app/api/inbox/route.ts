import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { Timestamp } from "firebase-admin/firestore";
import { ApiError, apiErrorResponse, requireUserId } from "@/lib/api-auth";
import { getAdminDb } from "@/lib/firebase-admin";
import { getPublicAuthor } from "@/lib/server-authors";

export const runtime = "nodejs";

function validId(value: unknown): value is string {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
}

function conversationId(first: string, second: string) {
  return createHash("sha256")
    .update(JSON.stringify([first, second].sort()))
    .digest("hex");
}

function success(data: unknown) {
  return NextResponse.json(data, {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function GET(request: Request) {
  try {
    const uid = await requireUserId(request);
    const db = getAdminDb();
    const peer = new URL(request.url).searchParams.get("with");

    if (peer && (!validId(peer) || peer === uid)) {
      throw new ApiError("Choose another author to message.", 400);
    }

    const [conversations, notifications] = await Promise.all([
      db
        .collection("conversations")
        .where("members", "array-contains", uid)
        .orderBy("updatedAt", "desc")
        .limit(50)
        .get(),
      db
        .collection("users")
        .doc(uid)
        .collection("notifications")
        .orderBy("createdAt", "desc")
        .limit(50)
        .get(),
    ]);

    let messages: { id: string; text: string; mine: boolean }[] = [];
    let peerName = "";
    let lastMessageId: string | null = null;

    if (peer) {
      const author = await getPublicAuthor(peer);

      if (!author) throw new ApiError("This author is unavailable.", 404);

      peerName = author.displayName;

      const reference = db
        .collection("conversations")
        .doc(conversationId(uid, peer));

      const conversation = await reference.get();

      if (conversation.exists) {
        const data = conversation.data()!;

        if (!data.members.includes(uid) || !data.members.includes(peer)) {
          throw new ApiError("You cannot open this conversation.", 403);
        }

        // Capture the last ID before loading messages. A later incoming
        // message must not accidentally be marked as read.
        lastMessageId = data.lastMessageId ?? null;

        const result = await reference
          .collection("messages")
          .orderBy("createdAt", "desc")
          .limit(50)
          .get();

        messages = result.docs.reverse().map((item) => ({
          id: item.id,
          text: String(item.data().text ?? ""),
          mine: item.data().senderId === uid,
        }));
      }
    }

    return success({
      conversations: conversations.docs.map((item) => {
        const data = item.data();
        const peerId = (data.members as string[]).find(
          (member) => member !== uid,
        )!;

        return {
          peerId,
          name: data.names?.[peerId] || "Chatter reader",
          preview: String(data.preview ?? ""),
          unread: data.unread?.[uid] === true,
        };
      }),
      notifications: notifications.docs.map((item) => ({
        id: item.id,
        storyId: String(item.data().storyId ?? ""),
        text: String(item.data().text ?? ""),
        read: item.data().read === true,
      })),
      messages,
      peerName,
      lastMessageId,
    });
  } catch (error) {
    return apiErrorResponse(error, "Inbox loading failed:");
  }
}

export async function POST(request: Request) {
  try {
    const uid = await requireUserId(request);
    const db = getAdminDb();
    const body = await request.json().catch(() => null);

    if (body?.action === "notification-read") {
      if (!validId(body.id) || typeof body.read !== "boolean") {
        throw new ApiError("Invalid notification.", 400);
      }

      const reference = db
        .collection("users")
        .doc(uid)
        .collection("notifications")
        .doc(body.id);

      await db.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(reference);

        if (!snapshot.exists) {
          throw new ApiError("Notification not found.", 404);
        }

        transaction.update(reference, { read: body.read });
      });

      return success({ ok: true });
    }

    if (!validId(body?.peerId) || body.peerId === uid) {
      throw new ApiError("Choose another author to message.", 400);
    }

    const peerId: string = body.peerId;
    const reference = db
      .collection("conversations")
      .doc(conversationId(uid, peerId));

    if (body.action === "conversation-read") {
      if (!validId(body.lastMessageId)) {
        throw new ApiError("Invalid message reference.", 400);
      }

      await db.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(reference);
        const data = snapshot.data();

        if (!data || !data.members.includes(uid)) {
          throw new ApiError("Conversation not found.", 404);
        }

        if (data.lastMessageId === body.lastMessageId) {
          transaction.update(reference, {
            unread: { ...data.unread, [uid]: false },
          });
        }
      });

      return success({ ok: true });
    }

    if (
      body.action !== "send" ||
      typeof body.text !== "string" ||
      !body.text.trim() ||
      body.text.trim().length > 2000 ||
      !validId(body.requestId)
    ) {
      throw new ApiError(
        "Write a message between 1 and 2,000 characters.",
        400,
      );
    }

    const peer = await getPublicAuthor(peerId);

    if (!peer) throw new ApiError("This author is unavailable.", 404);

    const ownProfile = await db.collection("users").doc(uid).get();
    const ownName =
      String(ownProfile.data()?.displayName ?? "")
        .trim()
        .slice(0, 80) || "Chatter reader";

    const messageRef = reference.collection("messages").doc(body.requestId);
    const text = body.text.trim();

    await db.runTransaction(async (transaction) => {
      const [conversation, existingMessage] = await Promise.all([
        transaction.get(reference),
        transaction.get(messageRef),
      ]);

      const data = conversation.data();

      if (data && !data.members.includes(uid)) {
        throw new ApiError("You cannot access this conversation.", 403);
      }

      if (existingMessage.exists) {
        const existing = existingMessage.data()!;

        if (existing.senderId !== uid || existing.text !== text) {
          throw new ApiError(
            "Message request conflicts with an earlier one.",
            409,
          );
        }

        return;
      }

      const now = Timestamp.now();

      transaction.set(messageRef, {
        senderId: uid,
        text,
        createdAt: now,
      });

      transaction.set(reference, {
        members: [uid, peerId].sort(),
        names: {
          [uid]: ownName,
          [peerId]: peer.displayName,
        },
        preview: text.slice(0, 120),
        lastMessageId: messageRef.id,
        unread: {
          ...data?.unread,
          [uid]: data?.unread?.[uid] === true,
          [peerId]: true,
        },
        updatedAt: now,
      });
    });

    return success({ ok: true });
  } catch (error) {
    return apiErrorResponse(error, "Inbox action failed:");
  }
}
