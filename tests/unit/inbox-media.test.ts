import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { encryptMedia, decryptMedia } from "../../lib/inbox-media-crypto";
import {
  validMediaFile,
  readMedia,
  packMedia,
  MEDIA_PREFIX,
  IMAGE_LIMIT,
  VIDEO_LIMIT,
} from "../../lib/inbox-media-content";
import { validOnceAccess } from "../../lib/inbox-media-access";

const identity = {
  id: "8a42a6a5-8e3c-4f31-aaf9-15eae58dd765",
  senderId: "alice",
  recipientId: "bob",
  name: "photo.png",
};
describe("private inbox attachments", () => {
  it("limits supported formats and file sizes", () => {
    expect(validMediaFile("image/png", IMAGE_LIMIT)).toBe(true);
    expect(validMediaFile("image/jpeg", IMAGE_LIMIT + 1)).toBe(false);
    expect(validMediaFile("video/mp4", VIDEO_LIMIT)).toBe(true);
    expect(validMediaFile("video/webm", VIDEO_LIMIT + 1)).toBe(false);
    expect(validMediaFile("image/svg+xml", 100)).toBe(false);
    expect(validMediaFile("image/png", 0)).toBe(false);
  });
  it("round trips encrypted bytes and a validated descriptor", async () => {
    const source = new Blob([new Uint8Array([137, 80, 78, 71, 1, 2, 3])], {
      type: "image/png",
    });
    const result = await encryptMedia(source, identity);
    expect(result.ciphertext.size).toBe(source.size + 16);
    expect(readMedia(packMedia(result.attachment))).toEqual(result.attachment);
    const decoded = await decryptMedia(
      await result.ciphertext.arrayBuffer(),
      result.attachment,
    );
    expect(new Uint8Array(await decoded.arrayBuffer())).toEqual(
      new Uint8Array(await source.arrayBuffer()),
    );
  });
  it("rejects altered ciphertext and substituted conversation metadata", async () => {
    const result = await encryptMedia(
      new Blob(["private bytes"], { type: "video/webm" }),
      identity,
    );
    const bytes = new Uint8Array(await result.ciphertext.arrayBuffer());
    bytes[0] ^= 1;
    await expect(
      decryptMedia(bytes.buffer, result.attachment),
    ).rejects.toThrow();
    await expect(
      decryptMedia(await result.ciphertext.arrayBuffer(), {
        ...result.attachment,
        recipientId: "eve",
      }),
    ).rejects.toThrow();
    await expect(
      decryptMedia(await result.ciphertext.arrayBuffer(), {
        ...result.attachment,
        mime: "video/mp4",
      }),
    ).rejects.toThrow();
    await expect(
      decryptMedia(new ArrayBuffer(2), result.attachment),
    ).rejects.toThrow();
  });
  it("rejects malformed media descriptors", () => {
    expect(readMedia(MEDIA_PREFIX + "{}")).toBeNull();
    expect(readMedia(MEDIA_PREFIX + "not JSON")).toBeNull();
    expect(readMedia("https://example.com/public.jpg")).toBeNull();
  });
  it("allows a valid view-once access token only for the opened recipient window", () => {
    const token = "a".repeat(43);
    const input = {
      uid: "bob",
      recipientId: "bob",
      opened: true,
      expiresAt: 2000,
      storedHash: createHash("sha256").update(token).digest("hex"),
      token,
      now: 1000,
    };
    expect(validOnceAccess(input)).toBe(true);
    expect(validOnceAccess({ ...input, uid: "alice" })).toBe(false);
    expect(validOnceAccess({ ...input, opened: false })).toBe(false);
    expect(validOnceAccess({ ...input, now: 2000 })).toBe(false);
    expect(validOnceAccess({ ...input, token: "b".repeat(43) })).toBe(false);
    expect(validOnceAccess({ ...input, expiresAt: NaN })).toBe(false);
    expect(validOnceAccess({ ...input, storedHash: "invalid" })).toBe(false);
  });
});
