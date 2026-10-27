import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { Timestamp } from "firebase-admin/firestore";
import { ApiError, apiErrorResponse, requireUserId } from "@/lib/api-auth";
import { getAdminDb } from "@/lib/firebase-admin";
import type { InboxMessage } from "@/lib/inbox-client";
import { nextMessageUsage } from "@/lib/message-limits";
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

    let messages: InboxMessage[] = [];
    let peerName = "";
    let lastMessageId: string | null = null;
    let blockedByMe = false;
    let canSend = false;

    if (peer) {
      const author = await getPublicAuthor(peer);

      if (!author) throw new ApiError("This author is unavailable.", 404);

      peerName = author.displayName;

      const [myBlock, theirBlock] = await Promise.all([
        db
          .collection("users")
          .doc(uid)
          .collection("blockedUsers")
          .doc(peer)
          .get(),
        db
          .collection("users")
          .doc(peer)
          .collection("blockedUsers")
          .doc(uid)
          .get(),
      ]);

      blockedByMe = myBlock.exists;
      canSend = !myBlock.exists && !theirBlock.exists;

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

        const mapped = result.docs.reverse().map((item): InboxMessage => {
          const message = item.data();
          const mine = message.senderId === uid;

          // Never include view-once ciphertext in the regular inbox response.
          // Version 2 also takes this path if its viewing flag is malformed.
          if (message.viewOnce === true || message.encrypted?.version === 2) {
            const validContext =
              message.viewOnce === true &&
              message.senderId === (mine ? uid : peer) &&
              message.recipientId === (mine ? peer : uid) &&
              typeof message.senderPublicKey === "string" &&
              typeof message.recipientPublicKey === "string";

            if (!validContext) {
              return {
                id: item.id,
                mine,
                text: "This view-once message is unavailable.",
                viewOnce: true,
                opened: true,
              };
            }

            return {
              id: item.id,
              mine,
              text:
                message.openedAt != null
                  ? "View-once message opened."
                  : "View-once message.",
              viewOnce: true,
              opened: message.openedAt != null,
              context: {
                messageId: item.id,
                senderId: message.senderId,
                recipientId: message.recipientId,
                senderPublicKey: message.senderPublicKey,
                recipientPublicKey: message.recipientPublicKey,
                viewOnce: true,
              },
            };
          }

          if (message.encrypted) {
            if (
              message.encrypted.version !== 1 ||
              typeof message.encrypted.nonce !== "string" ||
              typeof message.encrypted.ciphertext !== "string" ||
              typeof message.senderPublicKey !== "string" ||
              typeof message.recipientPublicKey !== "string" ||
              typeof message.senderId !== "string" ||
              typeof message.recipientId !== "string" ||
              message.senderId !== (mine ? uid : peer) ||
              message.recipientId !== (mine ? peer : uid)
            ) {
              return {
                id: item.id,
                mine,
                text: "Unsupported or invalid encrypted message.",
              };
            }

            return {
              id: item.id,
              mine,
              text: "",
              encrypted: {
                version: 1,
                nonce: message.encrypted.nonce,
                ciphertext: message.encrypted.ciphertext,
              },
              context: {
                messageId: item.id,
                senderId: message.senderId,
                recipientId: message.recipientId,
                senderPublicKey: message.senderPublicKey,
                recipientPublicKey: message.recipientPublicKey,
              },
            };
          }

          return {
            id: item.id,
            mine,
            text: String(message.text ?? ""),
          };
        });

        const deduped = new Map<string, InboxMessage>();

        for (const item of mapped) {
          if (!deduped.has(item.id)) {
            deduped.set(item.id, item);
          }
        }

        messages = Array.from(deduped.values());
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
      blockedByMe,
      canSend,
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

    if (body?.action === "send") {
      throw new ApiError(
        "Plaintext sending is disabled. Refresh Chatter to use encrypted messaging.",
        409,
      );
    }

    if (body?.action === "notifications-read") {
      if (
        !Array.isArray(body.ids) ||
        body.ids.length === 0 ||
        body.ids.length > 50 ||
        !body.ids.every(validId)
      ) {
        throw new ApiError("Choose valid notifications.", 400);
      }

      const ids = [...new Set(body.ids as string[])];

      const references = ids.map((id) =>
        db.collection("users").doc(uid).collection("notifications").doc(id),
      );

      await db.runTransaction(async (transaction) => {
        const snapshots = await Promise.all(
          references.map((item) => transaction.get(item)),
        );

        for (const snapshot of snapshots) {
          if (snapshot.exists && snapshot.data()?.read !== true) {
            transaction.update(snapshot.ref, {
              read: true,
            });
          }
        }
      });

      return success({ ok: true });
    }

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

    if (body.action === "block" || body.action === "unblock") {
      const blockRef = db
        .collection("users")
        .doc(uid)
        .collection("blockedUsers")
        .doc(peerId);

      if (body.action === "block") {
        const peer = await getPublicAuthor(peerId);

        if (!peer) {
          throw new ApiError("This author is unavailable.", 404);
        }

        await blockRef.set({ createdAt: Timestamp.now() });
      } else {
        await blockRef.delete();
      }

      return success({ ok: true });
    }

    if (body.action === "report") {
      const reasons = ["spam", "harassment", "threats", "other"];

      if (
        !validId(body.messageId) ||
        typeof body.reason !== "string" ||
        !reasons.includes(body.reason)
      ) {
        throw new ApiError("Choose a valid message and report reason.", 400);
      }

      const messageRef = reference.collection("messages").doc(body.messageId);

      const reportId = createHash("sha256")
        .update(JSON.stringify([uid, reference.id, body.messageId]))
        .digest("hex");

      const reportRef = db.collection("messageReports").doc(reportId);
      const quotaRef = db.collection("reportLimits").doc(uid);

      await db.runTransaction(async (transaction) => {
        const [conversation, message, existingReport, quota] =
          await Promise.all([
            transaction.get(reference),
            transaction.get(messageRef),
            transaction.get(reportRef),
            transaction.get(quotaRef),
          ]);

        const conversationData = conversation.data();
        const messageData = message.data();

        if (
          !conversationData ||
          !conversationData.members.includes(uid) ||
          !conversationData.members.includes(peerId) ||
          !messageData ||
          messageData.senderId !== peerId
        ) {
          throw new ApiError("You cannot report this message.", 403);
        }

        if (messageData.encrypted || messageData.viewOnce === true) {
          throw new ApiError(
            "Reporting encrypted messages requires explicit sharing of the decrypted message. This feature is not connected yet.",
            409,
          );
        }

        if (existingReport.exists) return;

        const now = Timestamp.now();
        const day = now.toDate().toISOString().slice(0, 10);
        const previous = quota.data();
        const count = previous?.day === day ? Number(previous.count ?? 0) : 0;

        if (count >= 10) {
          throw new ApiError("You’ve reached today’s report limit.", 429);
        }

        transaction.set(quotaRef, { day, count: count + 1 });

        transaction.set(reportRef, {
          reporterId: uid,
          reportedUserId: peerId,
          conversationId: reference.id,
          messageId: message.id,
          messageText: messageData.text,
          messageCreatedAt: messageData.createdAt,
          reason: body.reason,
          status: "open",
          createdAt: now,
        });
      });

      return success({ ok: true });
    }

    if (body.action === "conversation-read") {
      if (!validId(body.lastMessageId)) {
        throw new ApiError("Invalid message reference.", 400);
      }

      const result = await db.runTransaction(async (transaction) => {
        const conversation = await transaction.get(reference);
        const data = conversation.data();

        if (
          !data ||
          !Array.isArray(data.members) ||
          data.members.length !== 2 ||
          !data.members.includes(uid) ||
          !data.members.includes(peerId)
        ) {
          throw new ApiError("Conversation not found.", 404);
        }

        // The client must acknowledge the conversation version it saw.
        // A newer message must remain unread.
        if (data.lastMessageId !== body.lastMessageId) {
          return {
            markedRead: false,
            unread: data.unread?.[uid] === true,
          };
        }

        // Check all incoming messages, including view-once messages
        // older than the latest 50 displayed by the inbox.
        const incoming = await transaction.get(
          reference.collection("messages").where("senderId", "==", peerId),
        );

        const hasUnopenedViewOnce = incoming.docs.some((item) => {
          const message = item.data();

          return (
            (message.viewOnce === true || message.encrypted?.version === 2) &&
            message.openedAt == null
          );
        });

        const unread = hasUnopenedViewOnce;

        if (data.unread?.[uid] !== unread) {
          transaction.update(reference, {
            unread: {
              ...data.unread,
              [uid]: unread,
            },
          });
        }

        return {
          markedRead: !unread,
          unread,
        };
      });

      return success({
        ok: true,
        ...result,
      });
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
      const usageRef = db.collection("messageLimits").doc(uid);

      const [conversation, existingMessage, myBlock, theirBlock, usage] =
        await Promise.all([
          transaction.get(reference),
          transaction.get(messageRef),
          transaction.get(
            db
              .collection("users")
              .doc(uid)
              .collection("blockedUsers")
              .doc(peerId),
          ),
          transaction.get(
            db
              .collection("users")
              .doc(peerId)
              .collection("blockedUsers")
              .doc(uid),
          ),
          transaction.get(usageRef),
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

      if (myBlock.exists || theirBlock.exists) {
        throw new ApiError(
          "Messaging is unavailable for this conversation.",
          403,
        );
      }

      let nextUsage;

      try {
        nextUsage = nextMessageUsage(usage.data() ?? {}, Date.now());
      } catch (error) {
        throw new ApiError(
          error instanceof Error ? error.message : "Message limit reached.",
          429,
        );
      }

      transaction.set(usageRef, nextUsage);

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
