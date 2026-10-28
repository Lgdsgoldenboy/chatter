import sodium from "libsodium-wrappers";
import { readMedia } from "./inbox-media-content";
import { validMessageContent } from "@/lib/message-content";
import type { UnlockedInboxKeys } from "@/lib/inbox-keys";

export type MessageContext = {
  messageId: string;
  senderId: string;
  recipientId: string;
  senderPublicKey: string;
  recipientPublicKey: string;
  viewOnce?: boolean;
};

export type EncryptedMessage = {
  version: 1 | 2;
  nonce: string;
  ciphertext: string;
};

function encode(bytes: Uint8Array) {
  return sodium.to_base64(bytes, sodium.base64_variants.URLSAFE_NO_PADDING);
}

function decode(value: string, expectedLength?: number) {
  if (
    typeof value !== "string" ||
    value.length > 20_000 ||
    !/^[A-Za-z0-9_-]+$/.test(value)
  ) {
    throw new Error("Invalid encrypted message data.");
  }

  const bytes = sodium.from_base64(
    value,
    sodium.base64_variants.URLSAFE_NO_PADDING,
  );

  if (
    encode(bytes) !== value ||
    (expectedLength !== undefined && bytes.length !== expectedLength)
  ) {
    throw new Error("Invalid encrypted message data.");
  }

  return bytes;
}

function validateContext(context: MessageContext) {
  const validId = /^[a-zA-Z0-9_-]{1,128}$/;

  if (
    !validId.test(context.messageId) ||
    !validId.test(context.senderId) ||
    !validId.test(context.recipientId) ||
    context.senderId === context.recipientId
  ) {
    throw new Error("Invalid message context.");
  }

  if (context.viewOnce !== undefined && typeof context.viewOnce !== "boolean") {
    throw new Error("Invalid message viewing mode.");
  }

  decode(context.senderPublicKey, sodium.crypto_box_PUBLICKEYBYTES);
  decode(context.recipientPublicKey, sodium.crypto_box_PUBLICKEYBYTES);
}

function validateOwnKeys(keys: UnlockedInboxKeys) {
  if (keys.privateKey.length !== sodium.crypto_box_SECRETKEYBYTES) {
    throw new Error("Invalid private key.");
  }

  const derivedPublicKey = sodium.crypto_scalarmult_base(keys.privateKey);

  if (encode(derivedPublicKey) !== keys.publicKey) {
    throw new Error("Your messaging keys do not match.");
  }
}

export async function encryptInboxMessage(
  text: string,
  context: MessageContext,
  keys: UnlockedInboxKeys,
): Promise<EncryptedMessage> {
  await sodium.ready;

  validateContext(context);
  validateOwnKeys(keys);

  if (
    keys.ownerId !== context.senderId ||
    keys.publicKey !== context.senderPublicKey
  ) {
    throw new Error("These keys do not belong to the sender.");
  }

  const trimmed = text.trim();

  if (!validMessageContent(trimmed)) {
    throw new Error(
      "Write 1–2,000 characters, choose a sticker, or attach a photo/video.",
    );
  }

  const media = readMedia(trimmed);
  if (
    media &&
    (media.id !== context.messageId ||
      media.senderId !== context.senderId ||
      media.recipientId !== context.recipientId)
  )
    throw new Error("Attachment identity does not match the message.");

  const recipientKey = decode(
    context.recipientPublicKey,
    sodium.crypto_box_PUBLICKEYBYTES,
  );

  const nonce = sodium.randombytes_buf(sodium.crypto_box_NONCEBYTES);
  const version: 1 | 2 = context.viewOnce === true ? 2 : 1;

  const plaintext = sodium.from_string(
    JSON.stringify({
      version,
      messageId: context.messageId,
      senderId: context.senderId,
      recipientId: context.recipientId,
      senderPublicKey: context.senderPublicKey,
      recipientPublicKey: context.recipientPublicKey,
      ...(version === 2 ? { viewOnce: true } : {}),
      text: trimmed,
    }),
  );

  try {
    const ciphertext = sodium.crypto_box_easy(
      plaintext,
      nonce,
      recipientKey,
      keys.privateKey,
    );

    return {
      version,
      nonce: encode(nonce),
      ciphertext: encode(ciphertext),
    };
  } finally {
    sodium.memzero(plaintext);
  }
}

export async function decryptInboxMessage(
  encrypted: EncryptedMessage,
  context: MessageContext,
  keys: UnlockedInboxKeys,
): Promise<string> {
  await sodium.ready;

  validateContext(context);
  validateOwnKeys(keys);

  if (encrypted.version !== 1 && encrypted.version !== 2) {
    throw new Error("Unsupported encrypted message version.");
  }

  const expectedVersion = context.viewOnce === true ? 2 : 1;

  if (encrypted.version !== expectedVersion) {
    throw new Error("Message viewing mode does not match.");
  }

  const isSender = keys.ownerId === context.senderId;
  const isRecipient = keys.ownerId === context.recipientId;

  if (!isSender && !isRecipient) {
    throw new Error("These keys do not belong to this conversation.");
  }

  const expectedOwnKey = isSender
    ? context.senderPublicKey
    : context.recipientPublicKey;

  if (keys.publicKey !== expectedOwnKey) {
    throw new Error("This message uses different messaging keys.");
  }

  const otherPublicKey = decode(
    isSender ? context.recipientPublicKey : context.senderPublicKey,
    sodium.crypto_box_PUBLICKEYBYTES,
  );

  const nonce = decode(encrypted.nonce, sodium.crypto_box_NONCEBYTES);

  const ciphertext = decode(encrypted.ciphertext);

  if (ciphertext.length < sodium.crypto_box_MACBYTES) {
    throw new Error("Invalid encrypted message.");
  }

  let plaintext: Uint8Array | undefined;

  try {
    plaintext = sodium.crypto_box_open_easy(
      ciphertext,
      nonce,
      otherPublicKey,
      keys.privateKey,
    );

    const payload: unknown = JSON.parse(sodium.to_string(plaintext));

    if (
      typeof payload !== "object" ||
      payload === null ||
      !("version" in payload) ||
      payload.version !== encrypted.version ||
      (encrypted.version === 2 &&
        (!("viewOnce" in payload) || payload.viewOnce !== true)) ||
      (encrypted.version === 1 && "viewOnce" in payload) ||
      !("messageId" in payload) ||
      payload.messageId !== context.messageId ||
      !("senderId" in payload) ||
      payload.senderId !== context.senderId ||
      !("recipientId" in payload) ||
      payload.recipientId !== context.recipientId ||
      !("senderPublicKey" in payload) ||
      payload.senderPublicKey !== context.senderPublicKey ||
      !("recipientPublicKey" in payload) ||
      payload.recipientPublicKey !== context.recipientPublicKey ||
      !("text" in payload) ||
      typeof payload.text !== "string" ||
      !validMessageContent(payload.text)
    ) {
      throw new Error("Message context does not match.");
    }

    const media = readMedia(payload.text);
    if (
      media &&
      (media.id !== context.messageId ||
        media.senderId !== context.senderId ||
        media.recipientId !== context.recipientId)
    )
      throw new Error("Attachment identity does not match the message.");
    return payload.text;
  } catch {
    throw new Error(
      "Couldn’t authenticate this message. It may be damaged or use different keys.",
    );
  } finally {
    if (plaintext) sodium.memzero(plaintext);
  }
}
