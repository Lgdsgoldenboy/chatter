import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { Timestamp } from "firebase-admin/firestore";
import { ApiError, apiErrorResponse, requireUserId } from "@/lib/api-auth";
import { getAdminDb } from "@/lib/firebase-admin";
import {
  inboxCloudinary,
  inboxConversationId,
  inboxPublicId,
} from "@/lib/server-inbox-media";
import { validMediaFile, validMediaId } from "@/lib/inbox-media-content";

import { validOnceAccess } from "@/lib/inbox-media-access";

export const runtime = "nodejs";
export const maxDuration = 60;
export async function POST(request: Request) {
  try {
    const uid = await requireUserId(request);
    const body = await request.json().catch(() => null);
    if (
      !body ||
      !validMediaId(body.id) ||
      typeof body.peerId !== "string" ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(body.peerId) ||
      body.peerId === uid
    )
      throw new ApiError("Invalid attachment request.", 400);
    const peerId: string = body.peerId;
    const id: string = body.id;
    const db = getAdminDb();
    const mediaRef = db.doc(`inboxMedia/${id}`);
    const [myBlock, theirBlock, peer] = await Promise.all([
      db.doc(`users/${uid}/blockedUsers/${peerId}`).get(),
      db.doc(`users/${peerId}/blockedUsers/${uid}`).get(),
      db.doc(`users/${peerId}`).get(),
    ]);
    if (myBlock.exists || theirBlock.exists || !peer.exists)
      throw new ApiError(
        "Messaging is unavailable for this conversation.",
        403,
      );
    if (body.action === "reserve") {
      if (
        !validMediaFile(body.mime, body.size) ||
        typeof body.viewOnce !== "boolean"
      )
        throw new ApiError(
          "Choose a photo up to 5 MB or an MP4/WebM video up to 20 MB.",
          400,
        );
      const config = inboxCloudinary();
      const quota = db.doc(
        `inboxMediaLimits/${createHash("sha256").update(uid).digest("hex")}_${new Date().toISOString().slice(0, 10)}`,
      );
      const publicId = inboxPublicId(uid, id);
      await db.runTransaction(async (tx) => {
        const [existing, usage, ownKeys, peerKeys, blocked, blockedByPeer] =
          await Promise.all([
            tx.get(mediaRef),
            tx.get(quota),
            tx.get(db.doc(`inboxKeyBackups/${uid}`)),
            tx.get(db.doc(`inboxKeyBackups/${peerId}`)),
            tx.get(myBlock.ref),
            tx.get(theirBlock.ref),
          ]);
        if (blocked.exists || blockedByPeer.exists)
          throw new ApiError("Messaging is unavailable.", 403);
        if (
          !ownKeys.data()?.backup?.publicKey ||
          !peerKeys.data()?.backup?.publicKey
        )
          throw new ApiError("Both accounts must set up messages first.", 409);
        if (existing.exists)
          throw new ApiError("Choose the attachment again.", 409);
        const count = Number(usage.data()?.count ?? 0);
        if (!Number.isSafeInteger(count) || count < 0 || count >= 20)
          throw new ApiError(
            "Today’s attachment upload allowance is used. Try again tomorrow.",
            429,
          );
        tx.set(quota, { count: count + 1, updatedAt: Timestamp.now() });
        tx.create(mediaRef, {
          senderId: uid,
          recipientId: peerId,
          publicId,
          bytes: body.size + 16,
          viewOnce: body.viewOnce,
          state: "pending",
          createdAt: Timestamp.now(),
          cleanupAt: Timestamp.fromMillis(Date.now() + 86400000),
        });
      });
      const params = {
        timestamp: Math.floor(Date.now() / 1000),
        public_id: publicId,
        type: "authenticated",
        overwrite: false,
        allowed_formats: "bin",
      };
      return NextResponse.json(
        {
          cloudName: config.cloudName,
          apiKey: config.apiKey,
          signature: config.client.utils.api_sign_request(
            params,
            config.apiSecret,
          ),
          params,
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    if (body.action !== "download")
      throw new ApiError("Unknown attachment action.", 400);
    const conversationRef = db.doc(
      `conversations/${inboxConversationId(uid, peerId)}`,
    );
    const [conversation, message, media] = await Promise.all([
      conversationRef.get(),
      conversationRef.collection("messages").doc(id).get(),
      mediaRef.get(),
    ]);
    const members = conversation.data()?.members;
    const data = media.data();
    const msg = message.data();
    if (
      !Array.isArray(members) ||
      members.length !== 2 ||
      !members.includes(uid) ||
      !members.includes(peerId) ||
      !msg ||
      msg.mediaId !== id ||
      !data ||
      !["attached", "consumed"].includes(data.state) ||
      msg.senderId !== data.senderId ||
      msg.recipientId !== data.recipientId ||
      ![data.senderId, data.recipientId].includes(uid) ||
      ![data.senderId, data.recipientId].includes(peerId) ||
      data.publicId !== inboxPublicId(data.senderId, id) ||
      !Number.isSafeInteger(data.bytes) ||
      data.bytes < 17 ||
      data.bytes > 20 * 1024 * 1024 + 16
    )
      throw new ApiError("Attachment unavailable.", 404);
    if (msg.viewOnce === true) {
      if (
        !validOnceAccess({
          uid,
          recipientId: msg.recipientId,
          opened: !!msg.openedAt,
          expiresAt: Number(msg.mediaAccessExpiresAt?.toMillis()),
          storedHash: msg.mediaAccessHash,
          token: body.accessToken,
          now: Date.now(),
        })
      )
        throw new ApiError(
          "This view-once attachment is no longer available.",
          410,
        );
    }
    const { client } = inboxCloudinary();
    // Keep the provider URL server-side. Only ciphertext is streamed to the member.
    const url = client.url(data.publicId, {
      resource_type: "raw",
      type: "authenticated",
      sign_url: true,
      secure: true,
    });
    const upstream = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(55000)]),
    });
    if (!upstream.ok || !upstream.body)
      throw new ApiError("Could not download this attachment.", 502);
    const reader = upstream.body.getReader();
    let received = 0;
    const expectedBytes = data.bytes as number;
    const stream = new ReadableStream({
      async pull(controller) {
        try {
          const { value, done } = await reader.read();
          if (done) {
            if (received !== expectedBytes)
              throw new Error("Incomplete attachment.");
            controller.close();
            return;
          }
          received += value.byteLength;
          if (received > expectedBytes)
            throw new Error("Unexpected attachment size.");
          controller.enqueue(value);
        } catch (error) {
          await reader.cancel().catch(() => undefined);
          controller.error(error);
        }
      },
      cancel() {
        return reader.cancel();
      },
    });
    return new Response(stream, {
      headers: {
        "Content-Type": "application/octet-stream",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Length": String(expectedBytes),
      },
    });
  } catch (error) {
    return apiErrorResponse(error, "Inbox media failed:");
  }
}
