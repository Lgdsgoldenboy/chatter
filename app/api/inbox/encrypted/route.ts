import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { ApiError, apiErrorResponse, requireUserId } from "@/lib/api-auth";
import { getAdminDb } from "@/lib/firebase-admin";
import { nextMessageUsage } from "@/lib/message-limits";
import { getPublicAuthor } from "@/lib/server-authors";

export const runtime = "nodejs";

function validId(value: unknown): value is string {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
}

function validEncoded(
  value: unknown,
  minimumBytes: number,
  maximumBytes: number,
): value is string {
  if (
    typeof value !== "string" ||
    value.length > 20_000 ||
    !/^[A-Za-z0-9_-]+$/.test(value)
  ) {
    return false;
  }

  const bytes = Buffer.from(value, "base64url");

  return (
    bytes.length >= minimumBytes &&
    bytes.length <= maximumBytes &&
    bytes.toString("base64url") === value
  );
}

function conversationId(first: string, second: string) {
  return createHash("sha256")
    .update(JSON.stringify([first, second].sort()))
    .digest("hex");
}

function validMembers(members: unknown, first: string, second: string) {
  return (
    Array.isArray(members) &&
    members.length === 2 &&
    members.includes(first) &&
    members.includes(second)
  );
}

function success(data: unknown) {
  return NextResponse.json(data, {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: Request) {
  try {
    const uid = await requireUserId(request);
    const body = await request.json().catch(() => null);

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      !validId(body.peerId) ||
      body.peerId === uid
    ) {
      throw new ApiError("Choose another author to message.", 400);
    }

    if ("text" in body) {
      throw new ApiError(
        "Send encrypted content without a plaintext text field.",
        400,
      );
    }

    const peerId: string = body.peerId;
    const db = getAdminDb();

    const conversationRef = db
      .collection("conversations")
      .doc(conversationId(uid, peerId));

    // View-once retrieval: the transaction returns the envelope
    // only after deleting its stored ciphertext.
    if (body.action === "open-once") {
      if (
        !validId(body.messageId) ||
        !validEncoded(body.senderPublicKey, 32, 32) ||
        !validEncoded(body.recipientPublicKey, 32, 32)
      ) {
        throw new ApiError("Invalid message reference.", 400);
      }

      const messageId: string = body.messageId;
      const messageRef = conversationRef.collection("messages").doc(messageId);

      const result = await db.runTransaction(async (transaction) => {
        const [conversation, message, myBlock, theirBlock] = await Promise.all([
          transaction.get(conversationRef),
          transaction.get(messageRef),
          transaction.get(db.doc(`users/${uid}/blockedUsers/${peerId}`)),
          transaction.get(db.doc(`users/${peerId}/blockedUsers/${uid}`)),
        ]);

        if (!validMembers(conversation.data()?.members, uid, peerId)) {
          throw new ApiError("You cannot open this conversation.", 403);
        }

        if (myBlock.exists || theirBlock.exists) {
          throw new ApiError(
            "Messaging is unavailable for this conversation.",
            403,
          );
        }

        const data = message.data();

        if (
          !data ||
          data.senderId !== peerId ||
          data.recipientId !== uid ||
          data.viewOnce !== true
        ) {
          throw new ApiError("This message is unavailable.", 404);
        }

        // Compare against the keys the browser verified before
        // consuming the message.
        if (
          data.senderPublicKey !== body.senderPublicKey ||
          data.recipientPublicKey !== body.recipientPublicKey
        ) {
          throw new ApiError(
            "Messaging keys do not match. Refresh and verify them.",
            409,
          );
        }

        if (data.openedAt != null) {
          throw new ApiError("This message has already been opened.", 410);
        }

        if (
          data.encrypted?.version !== 2 ||
          !validEncoded(data.encrypted.nonce, 24, 24) ||
          !validEncoded(data.encrypted.ciphertext, 17, 14_000)
        ) {
          throw new ApiError("This encrypted message is unavailable.", 409);
        }

        const envelope = {
          encrypted: {
            version: 2 as const,
            nonce: data.encrypted.nonce,
            ciphertext: data.encrypted.ciphertext,
          },
          context: {
            messageId,
            senderId: peerId,
            recipientId: uid,
            senderPublicKey: data.senderPublicKey as string,
            recipientPublicKey: data.recipientPublicKey as string,
            viewOnce: true,
          },
        };

        transaction.update(messageRef, {
          encrypted: FieldValue.delete(),
          openedAt: Timestamp.now(),
        });

        return envelope;
      });

      return success(result);
    }

    // Existing clients omit action when sending.
    if (body.action !== undefined && body.action !== "send") {
      throw new ApiError("Unknown messaging action.", 400);
    }

    if (
      !validId(body.requestId) ||
      !validEncoded(body.senderPublicKey, 32, 32) ||
      !validEncoded(body.recipientPublicKey, 32, 32) ||
      (body.viewOnce !== undefined && typeof body.viewOnce !== "boolean")
    ) {
      throw new ApiError("Invalid encrypted message.", 400);
    }

    const viewOnce = body.viewOnce === true;
    const version: 1 | 2 = viewOnce ? 2 : 1;

    if (
      body.encrypted?.version !== version ||
      !validEncoded(body.encrypted.nonce, 24, 24) ||
      !validEncoded(body.encrypted.ciphertext, 17, 14_000)
    ) {
      throw new ApiError("Invalid encrypted message.", 400);
    }

    const requestId: string = body.requestId;
    const senderPublicKey: string = body.senderPublicKey;
    const recipientPublicKey: string = body.recipientPublicKey;

    const encrypted = {
      version,
      nonce: body.encrypted.nonce as string,
      ciphertext: body.encrypted.ciphertext as string,
    };

    // Retain this digest after consumption so retrying a send
    // cannot restore the deleted ciphertext.
    const envelopeHash = createHash("sha256")
      .update(
        JSON.stringify([
          requestId,
          uid,
          peerId,
          senderPublicKey,
          recipientPublicKey,
          viewOnce,
          encrypted.version,
          encrypted.nonce,
          encrypted.ciphertext,
        ]),
      )
      .digest("hex");

    const [peer, ownProfile] = await Promise.all([
      getPublicAuthor(peerId),
      db.doc(`users/${uid}`).get(),
    ]);

    if (!peer) {
      throw new ApiError("This author is unavailable.", 404);
    }

    const ownName =
      String(ownProfile.data()?.displayName ?? "")
        .trim()
        .slice(0, 80) || "Chatter reader";

    const messageRef = conversationRef.collection("messages").doc(requestId);

    const usageRef = db.doc(`messageLimits/${uid}`);

    await db.runTransaction(async (transaction) => {
      const [
        conversation,
        existingMessage,
        ownKeys,
        peerKeys,
        myBlock,
        theirBlock,
        usage,
      ] = await Promise.all([
        transaction.get(conversationRef),
        transaction.get(messageRef),
        transaction.get(db.doc(`inboxKeyBackups/${uid}`)),
        transaction.get(db.doc(`inboxKeyBackups/${peerId}`)),
        transaction.get(db.doc(`users/${uid}/blockedUsers/${peerId}`)),
        transaction.get(db.doc(`users/${peerId}/blockedUsers/${uid}`)),
        transaction.get(usageRef),
      ]);

      const conversationData = conversation.data();

      if (
        conversation.exists &&
        !validMembers(conversationData?.members, uid, peerId)
      ) {
        throw new ApiError("You cannot access this conversation.", 403);
      }

      if (existingMessage.exists) {
        const existing = existingMessage.data()!;

        const sameIdentity =
          existing.senderId === uid &&
          existing.recipientId === peerId &&
          existing.senderPublicKey === senderPublicKey &&
          existing.recipientPublicKey === recipientPublicKey &&
          (existing.viewOnce === true) === viewOnce;

        const sameEnvelope =
          typeof existing.envelopeHash === "string"
            ? existing.envelopeHash === envelopeHash
            : !viewOnce &&
              existing.encrypted?.version === 1 &&
              existing.encrypted?.nonce === encrypted.nonce &&
              existing.encrypted?.ciphertext === encrypted.ciphertext;

        if (!sameIdentity || !sameEnvelope) {
          throw new ApiError(
            "Message request conflicts with an earlier one.",
            409,
          );
        }

        // An identical retry succeeds without rewriting anything,
        // including an already-consumed view-once message.
        return;
      }

      if (myBlock.exists || theirBlock.exists) {
        throw new ApiError(
          "Messaging is unavailable for this conversation.",
          403,
        );
      }

      const ownBackup = ownKeys.data()?.backup;
      const peerBackup = peerKeys.data()?.backup;

      if (
        ownBackup?.ownerId !== uid ||
        peerBackup?.ownerId !== peerId ||
        ownBackup?.version !== 1 ||
        peerBackup?.version !== 1 ||
        ownBackup?.publicKey !== senderPublicKey ||
        peerBackup?.publicKey !== recipientPublicKey
      ) {
        throw new ApiError(
          "Messaging keys are unavailable or have changed. Refresh and verify them again.",
          409,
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

      const now = Timestamp.now();

      transaction.set(usageRef, nextUsage);

      transaction.create(messageRef, {
        senderId: uid,
        recipientId: peerId,
        senderPublicKey,
        recipientPublicKey,
        encrypted,
        envelopeHash,
        viewOnce,
        createdAt: now,
      });

      transaction.set(conversationRef, {
        members: [uid, peerId].sort(),
        names: {
          [uid]: ownName,
          [peerId]: peer.displayName,
        },
        preview: viewOnce ? "View-once message" : "Encrypted message",
        lastMessageId: requestId,
        unread: {
          ...conversationData?.unread,
          [uid]: conversationData?.unread?.[uid] === true,
          [peerId]: true,
        },
        updatedAt: now,
      });
    });

    return success({ ok: true });
  } catch (error) {
    return apiErrorResponse(error, "Encrypted messaging failed:");
  }
}
