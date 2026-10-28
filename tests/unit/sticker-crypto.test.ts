import { describe, expect, it } from "vitest";
import sodium from "libsodium-wrappers";
import {
  encryptInboxMessage,
  decryptInboxMessage,
} from "../../lib/inbox-crypto";
import { packSticker, readSticker } from "../../lib/message-content";
const image =
  "data:image/webp;base64,UklGRpwAAABXRUJQVlA4WAoAAAAQAAAAnwAAnwAAQUxQSBAAAAABB1DkiAgAKNL//xTR/9QPVlA4IGYAAABwCACdASqgAKAAPm02mUmkIyKhIGgAgA2JaW7hdfAAQONVSbJiHVUmyYh1VJsmIdVSbJiHVUmyYh1VJsmIdVSbJiHVUmyYh1VJsloAAP7/Ekfer///i0P8lP9jWSdXXEECAAAAAAA=";
describe("encrypted stickers", () => {
  for (const viewOnce of [false, true]) {
    it(`authenticates a ${viewOnce ? "view-once" : "normal"} sticker for sender and recipient`, async () => {
      await sodium.ready;
      const sender = sodium.crypto_box_keypair();
      const recipient = sodium.crypto_box_keypair();
      const encode = (key: Uint8Array) =>
        sodium.to_base64(key, sodium.base64_variants.URLSAFE_NO_PADDING);
      const alice = {
        ownerId: "alice",
        publicKey: encode(sender.publicKey),
        privateKey: sender.privateKey,
      };
      const bob = {
        ownerId: "bob",
        publicKey: encode(recipient.publicKey),
        privateKey: recipient.privateKey,
      };
      const context = {
        messageId: "sticker-123",
        senderId: "alice",
        recipientId: "bob",
        senderPublicKey: alice.publicKey,
        recipientPublicKey: bob.publicKey,
        viewOnce,
      };
      const value = packSticker({ dataUrl: image, label: "Hello" });
      try {
        const encrypted = await encryptInboxMessage(value, context, alice);
        expect(encrypted.version).toBe(viewOnce ? 2 : 1);
        expect(
          Buffer.from(encrypted.ciphertext, "base64url").length,
        ).toBeLessThan(14000);
        expect(await decryptInboxMessage(encrypted, context, bob)).toBe(value);
        expect(
          readSticker(await decryptInboxMessage(encrypted, context, alice))
            ?.dataUrl,
        ).toBe(image);
        await expect(
          decryptInboxMessage(
            encrypted,
            { ...context, messageId: "substituted" },
            bob,
          ),
        ).rejects.toThrow();
      } finally {
        sodium.memzero(sender.privateKey);
        sodium.memzero(recipient.privateKey);
      }
    });
  }
});
