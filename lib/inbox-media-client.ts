"use client";
import { getFirebaseAuth } from "@/lib/firebase";
import { authenticatedRequest } from "@/lib/inbox-client";
import { encryptMedia, decryptMedia } from "./inbox-media-crypto";
import type { MediaAttachment } from "./inbox-media-content";

function checkOwner(uid: string, signal: AbortSignal) {
  signal.throwIfAborted();
  if (getFirebaseAuth().currentUser?.uid !== uid)
    throw new Error("Your account changed. Reopen the conversation.");
}
export async function uploadInboxMedia(
  file: File,
  senderId: string,
  recipientId: string,
  viewOnce: boolean,
  signal: AbortSignal,
  onProgress: (percent: number) => void,
): Promise<MediaAttachment> {
  checkOwner(senderId, signal);
  onProgress(0);
  const id = crypto.randomUUID();
  const { attachment, ciphertext } = await encryptMedia(file, {
    id,
    senderId,
    recipientId,
    name: file.name.slice(0, 120) || "Attachment",
  });
  checkOwner(senderId, signal);
  const grant = await authenticatedRequest<{
    cloudName: string;
    apiKey: string;
    signature: string;
    params: Record<string, string | number | boolean>;
  }>("/api/inbox/media", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({
      action: "reserve",
      id,
      peerId: recipientId,
      mime: attachment.mime,
      size: attachment.size,
      viewOnce,
    }),
  });
  checkOwner(senderId, signal);
  if (!/^[a-zA-Z0-9_-]+$/.test(grant.cloudName))
    throw new Error("Invalid upload configuration.");
  const form = new FormData();
  for (const [key, value] of Object.entries(grant.params))
    form.append(key, String(value));
  form.append("api_key", grant.apiKey);
  form.append("signature", grant.signature);
  form.append("file", ciphertext, `${id}.bin`);
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    function abort() {
      xhr.abort();
    }
    function finish(error?: Error) {
      signal.removeEventListener("abort", abort);
      if (error) reject(error);
      else resolve();
    }
    xhr.open(
      "POST",
      `https://api.cloudinary.com/v1_1/${grant.cloudName}/raw/upload`,
    );
    xhr.timeout = 180000;
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable)
        onProgress(
          Math.min(99, Math.round((event.loaded / event.total) * 100)),
        );
    };
    xhr.onerror = () =>
      finish(new Error("Upload failed. Check your connection and retry."));
    xhr.ontimeout = () =>
      finish(new Error("Upload timed out. Try a smaller file or retry."));
    xhr.onabort = () =>
      finish(new DOMException("Upload cancelled.", "AbortError"));
    xhr.onload = () => {
      if (xhr.status < 200 || xhr.status >= 300) {
        finish(
          new Error(
            "The upload provider rejected this attachment. Check your Cloudinary account limits and media settings.",
          ),
        );
        return;
      }
      try {
        const result = JSON.parse(xhr.responseText);
        if (
          result.public_id !== grant.params.public_id ||
          result.resource_type !== "raw" ||
          result.bytes !== attachment.size + 16
        )
          throw new Error("Upload verification failed.");
        finish();
      } catch {
        finish(new Error("Upload verification failed."));
      }
    };
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) {
      finish(new DOMException("Upload cancelled.", "AbortError"));
      return;
    }
    xhr.send(form);
  });
  checkOwner(senderId, signal);
  onProgress(100);
  return attachment;
}

export async function downloadInboxMedia(
  attachment: MediaAttachment,
  accessToken: string | undefined,
  signal: AbortSignal,
): Promise<Blob> {
  const user = getFirebaseAuth().currentUser;
  if (
    !user ||
    ![attachment.senderId, attachment.recipientId].includes(user.uid)
  )
    throw new Error("Sign in to the correct conversation.");
  const token = await user.getIdToken();
  checkOwner(user.uid, signal);
  const response = await fetch("/api/inbox/media", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    cache: "no-store",
    signal,
    body: JSON.stringify({
      action: "download",
      id: attachment.id,
      peerId:
        user.uid === attachment.senderId
          ? attachment.recipientId
          : attachment.senderId,
      accessToken,
    }),
  });
  if (!response.ok)
    throw new Error(
      response.status === 410
        ? "This view-once attachment is no longer available."
        : "Could not load this attachment. Please retry.",
    );
  if (!response.body) throw new Error("The attachment is unavailable.");
  const reader = response.body.getReader();
  const bytes = new Uint8Array(attachment.size + 16);
  let offset = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (offset + value.length > bytes.length)
        throw new Error("Unexpected attachment size.");
      bytes.set(value, offset);
      offset += value.length;
    }
    if (offset !== bytes.length)
      throw new Error("The attachment download was interrupted.");
    checkOwner(user.uid, signal);
    const blob = await decryptMedia(bytes.buffer, attachment);
    checkOwner(user.uid, signal);
    return blob;
  } finally {
    await reader.cancel().catch(() => undefined);
    bytes.fill(0);
  }
}
