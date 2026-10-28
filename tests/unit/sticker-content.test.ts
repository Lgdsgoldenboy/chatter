import { describe, expect, it } from "vitest";
import {
  packSticker,
  readSticker,
  validStickerImage,
  validMessageContent,
  STICKER_PREFIX,
} from "../../lib/message-content";
const fixtures = {
  small:
    "data:image/webp;base64,UklGRpwAAABXRUJQVlA4WAoAAAAQAAAAnwAAnwAAQUxQSBAAAAABB1DkiAgAKNL//xTR/9QPVlA4IGYAAABwCACdASqgAKAAPm02mUmkIyKhIGgAgA2JaW7hdfAAQONVSbJiHVUmyYh1VJsmIdVSbJiHVUmyYh1VJsmIdVSbJiHVUmyYh1VJsloAAP7/Ekfer///i0P8lP9jWSdXXEECAAAAAAA=",
  lossless:
    "data:image/webp;base64,UklGRiQAAABXRUJQVlA4TBcAAAAvf8AfEAdQvHoUqshhABLC//9KRP9T/wA=",
  oversized:
    "data:image/webp;base64,UklGRmwAAABXRUJQVlA4WAoAAAAQAAAAKwEAAAAAQUxQSAoAAAABB1DkiAhERP8DVlA4IDwAAACwAwCdASosAQEAPm02mUmkIyKhIagAgA2JaQAADYqnDhw4cOHCsAD+7v+d6v//+LQ/yU/2NZJLl4AAAAA=",
};
describe("sticker message validation", () => {
  it("preserves ordinary text and its limit", () => {
    expect(validMessageContent("Hello 👋")).toBe(true);
    expect(validMessageContent("a".repeat(2000))).toBe(true);
    expect(validMessageContent("a".repeat(2001))).toBe(false);
    expect(validMessageContent("   ")).toBe(false);
    expect(readSticker("Hello 👋")).toBeNull();
  });
  it("round trips a static sticker with a label", () => {
    const sticker = { dataUrl: fixtures.small, label: "My photo" };
    expect(readSticker(packSticker(sticker))).toEqual(sticker);
    expect(validMessageContent(packSticker(sticker))).toBe(true);
    expect(validStickerImage(fixtures.lossless)).toBe(true);
  });
  it("rejects remote URLs, SVG and malformed data", () => {
    for (const dataUrl of [
      "https://example.com/private.webp",
      "data:image/svg+xml,<svg/>",
      "data:image/webp;base64,AAAA",
      fixtures.small.slice(0, -3),
    ]) {
      expect(validStickerImage(dataUrl)).toBe(false);
      expect(() => packSticker({ dataUrl, label: "Bad" })).toThrow();
    }
  });
  it("rejects oversized image dimensions and encoded bytes", () => {
    expect(validStickerImage(fixtures.oversized)).toBe(false);
    expect(
      validStickerImage("data:image/webp;base64," + "A".repeat(8004)),
    ).toBe(false);
  });
  it("rejects malformed envelopes and unexpected fields", () => {
    expect(readSticker(STICKER_PREFIX + "not json")).toBeNull();
    expect(validMessageContent(STICKER_PREFIX + "{}")).toBe(false);
    expect(
      readSticker(
        STICKER_PREFIX +
          JSON.stringify({ dataUrl: fixtures.small, label: "ok", extra: "x" }),
      ),
    ).toBeNull();
  });
  it("rejects animated WebP flags", () => {
    const raw = atob(fixtures.small.slice(23));
    // Pillow's RGBA output includes VP8X; set its animation bit.
    expect(raw.slice(12, 16)).toBe("VP8X");
    const animated =
      raw.slice(0, 20) +
      String.fromCharCode(raw.charCodeAt(20) | 2) +
      raw.slice(21);
    expect(validStickerImage("data:image/webp;base64," + btoa(animated))).toBe(
      false,
    );
  });
});
