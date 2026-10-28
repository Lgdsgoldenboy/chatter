import { MEDIA_PREFIX, readMedia } from "./inbox-media-content";
export const STICKER_PREFIX = "\u001eCHATTER_STICKER_V1:";
export const MAX_STICKER_BYTES = 6000;
export type Sticker = { dataUrl: string; label: string };

// Only small, static WebP images are accepted. Inspect dimensions before
// handing an incoming image to the browser decoder.
export function validStickerImage(value: unknown): value is string {
  if (typeof value !== "string" || !value.startsWith("data:image/webp;base64,"))
    return false;
  const encoded = value.slice(23);
  if (encoded.length > 8000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))
    return false;
  try {
    const raw = atob(encoded);
    if (
      btoa(raw) !== encoded ||
      raw.length < 26 ||
      raw.length > MAX_STICKER_BYTES
    )
      return false;
    const byte = (n: number) => raw.charCodeAt(n);
    const uint = (n: number, count: number) => {
      let result = 0;
      for (let i = 0; i < count; i++) result += byte(n + i) * 2 ** (i * 8);
      return result;
    };
    if (
      raw.slice(0, 4) !== "RIFF" ||
      raw.slice(8, 12) !== "WEBP" ||
      uint(4, 4) + 8 !== raw.length
    )
      return false;
    const dimensions = (width: number, height: number) =>
      width > 0 && height > 0 && width <= 256 && height <= 256;
    let images = 0;
    let offset = 12;
    while (offset + 8 <= raw.length) {
      const kind = raw.slice(offset, offset + 4);
      const size = uint(offset + 4, 4);
      const start = offset + 8;
      if (start + size > raw.length || kind === "ANIM" || kind === "ANMF")
        return false;
      if (kind === "VP8X") {
        if (
          size !== 10 ||
          byte(start) & 2 ||
          !dimensions(uint(start + 4, 3) + 1, uint(start + 7, 3) + 1)
        )
          return false;
      } else if (kind === "VP8 ") {
        if (
          size < 10 ||
          byte(start) & 1 ||
          raw.slice(start + 3, start + 6) !== "\x9d\x01\x2a" ||
          !dimensions(uint(start + 6, 2) & 16383, uint(start + 8, 2) & 16383)
        )
          return false;
        images++;
      } else if (kind === "VP8L") {
        if (size < 5 || byte(start) !== 47) return false;
        const bits = uint(start + 1, 4);
        if (!dimensions((bits & 16383) + 1, ((bits >>> 14) & 16383) + 1))
          return false;
        images++;
      }
      offset = start + size + (size % 2);
    }
    return offset === raw.length && images === 1;
  } catch {
    return false;
  }
}

export function readSticker(value: string): Sticker | null {
  if (!value.startsWith(STICKER_PREFIX) || value.length > 8500) return null;
  try {
    const item: unknown = JSON.parse(value.slice(STICKER_PREFIX.length));
    if (
      !item ||
      typeof item !== "object" ||
      Array.isArray(item) ||
      Object.keys(item).length !== 2 ||
      !("dataUrl" in item) ||
      !("label" in item) ||
      typeof item.label !== "string" ||
      item.label.length < 1 ||
      item.label.length > 80 ||
      !validStickerImage(item.dataUrl)
    )
      return null;
    return { dataUrl: item.dataUrl, label: item.label };
  } catch {
    return null;
  }
}

export function packSticker(sticker: Sticker): string {
  const value =
    STICKER_PREFIX +
    JSON.stringify({
      dataUrl: sticker.dataUrl,
      label: sticker.label.trim() || "Custom sticker",
    });
  if (!readSticker(value))
    throw new Error(
      "This sticker is invalid or too large. Try a simpler image.",
    );
  return value;
}

export function validMessageContent(value: string): boolean {
  if (value.startsWith(MEDIA_PREFIX)) return readMedia(value) !== null;
  if (value.startsWith(STICKER_PREFIX)) return readSticker(value) !== null;
  return value.trim().length > 0 && value.length <= 2000;
}
