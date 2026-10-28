import {
  decodeMediaBytes,
  encodeMediaBytes,
  mediaAAD,
  validMediaFile,
  packMedia,
  type MediaAttachment,
} from "./inbox-media-content";

export async function encryptMedia(
  file: Blob,
  identity: Pick<MediaAttachment, "id" | "senderId" | "recipientId" | "name">,
): Promise<{ attachment: MediaAttachment; ciphertext: Blob }> {
  if (!validMediaFile(file.type, file.size))
    throw new Error(
      "Choose a photo up to 5 MB or an MP4/WebM video up to 20 MB.",
    );
  const secret = crypto.getRandomValues(new Uint8Array(32));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const attachment: MediaAttachment = {
    ...identity,
    mime: file.type,
    size: file.size,
    key: encodeMediaBytes(secret),
    iv: encodeMediaBytes(iv),
  };
  packMedia(attachment);
  const plaintext = new Uint8Array(await file.arrayBuffer());
  try {
    const key = await crypto.subtle.importKey("raw", secret, "AES-GCM", false, [
      "encrypt",
    ]);
    const bytes = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: mediaAAD(attachment) },
      key,
      plaintext,
    );
    return {
      attachment,
      ciphertext: new Blob([bytes], { type: "application/octet-stream" }),
    };
  } finally {
    secret.fill(0);
    plaintext.fill(0);
  }
}

export async function decryptMedia(
  bytes: ArrayBuffer,
  attachment: MediaAttachment,
): Promise<Blob> {
  packMedia(attachment);
  if (bytes.byteLength !== attachment.size + 16)
    throw new Error("The attachment is incomplete or damaged.");
  const secret = decodeMediaBytes(attachment.key, 32);
  try {
    const key = await crypto.subtle.importKey("raw", secret, "AES-GCM", false, [
      "decrypt",
    ]);
    const plaintext = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: decodeMediaBytes(attachment.iv, 12),
        additionalData: mediaAAD(attachment),
      },
      key,
      bytes,
    );
    const blob = new Blob([plaintext], { type: attachment.mime });
    new Uint8Array(plaintext).fill(0);
    return blob;
  } finally {
    secret.fill(0);
  }
}
