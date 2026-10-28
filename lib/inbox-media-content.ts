export const MEDIA_PREFIX = "\u001eCHATTER_MEDIA_V1:";
export const IMAGE_LIMIT = 5 * 1024 * 1024;
export const VIDEO_LIMIT = 20 * 1024 * 1024;
export const MEDIA_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "video/mp4",
  "video/webm",
] as const;
export type MediaType = (typeof MEDIA_TYPES)[number];
export type MediaAttachment = {
  id: string;
  senderId: string;
  recipientId: string;
  mime: MediaType;
  size: number;
  name: string;
  key: string;
  iv: string;
};
export function validMediaId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
      value,
    )
  );
}
export function validMediaFile(
  mime: unknown,
  size: unknown,
): mime is MediaType {
  return (
    typeof mime === "string" &&
    MEDIA_TYPES.includes(mime as MediaType) &&
    typeof size === "number" &&
    Number.isSafeInteger(size) &&
    size > 0 &&
    size <= (mime.startsWith("image/") ? IMAGE_LIMIT : VIDEO_LIMIT)
  );
}
export function encodeMediaBytes(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}
export function decodeMediaBytes(
  value: string,
  length: number,
): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]+$/.test(value) || value.length > 100)
    throw new Error("Invalid media key.");
  const bytes = Uint8Array.from(
    atob(value.replaceAll("-", "+").replaceAll("_", "/")),
    (char) => char.charCodeAt(0),
  );
  if (bytes.length !== length || encodeMediaBytes(bytes) !== value)
    throw new Error("Invalid media key.");
  return bytes;
}
export function readMedia(value: string): MediaAttachment | null {
  if (!value.startsWith(MEDIA_PREFIX) || value.length > 1800) return null;
  try {
    const item = JSON.parse(
      value.slice(MEDIA_PREFIX.length),
    ) as Partial<MediaAttachment>;
    if (
      !item ||
      typeof item !== "object" ||
      Array.isArray(item) ||
      Object.keys(item).length !== 8 ||
      !validMediaId(item.id) ||
      !validMediaFile(item.mime, item.size) ||
      typeof item.name !== "string" ||
      item.name.length < 1 ||
      item.name.length > 120 ||
      typeof item.key !== "string" ||
      typeof item.iv !== "string" ||
      typeof item.senderId !== "string" ||
      typeof item.recipientId !== "string" ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(item.senderId) ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(item.recipientId) ||
      item.senderId === item.recipientId
    )
      return null;
    decodeMediaBytes(item.key, 32);
    decodeMediaBytes(item.iv, 12);
    return item as MediaAttachment;
  } catch {
    return null;
  }
}
export function packMedia(item: MediaAttachment): string {
  const value = MEDIA_PREFIX + JSON.stringify(item);
  if (!readMedia(value)) throw new Error("Invalid attachment.");
  return value;
}
export function mediaAAD(
  item: Pick<
    MediaAttachment,
    "id" | "senderId" | "recipientId" | "mime" | "size"
  >,
): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(
    JSON.stringify([
      "chatter-media-v1",
      item.id,
      item.senderId,
      item.recipientId,
      item.mime,
      item.size,
    ]),
  );
}
