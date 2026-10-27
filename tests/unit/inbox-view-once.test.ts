import { describe, expect, it } from "vitest";
import {
  decryptInboxMessage,
  encryptInboxMessage,
  type MessageContext,
} from "../../lib/inbox-crypto";
import { clearInboxKeys, createInboxKeys } from "../../lib/inbox-keys";

describe("view-once encryption", () => {
  async function setup() {
    const alice = await createInboxKeys("alice");
    const bob = await createInboxKeys("bob");

    const context: MessageContext = {
      messageId: "view-once-test",
      senderId: "alice",
      recipientId: "bob",
      senderPublicKey: alice.keys.publicKey,
      recipientPublicKey: bob.keys.publicKey,
      viewOnce: true,
    };

    return { alice, bob, context };
  }

  it("decrypts a view-once envelope with the correct context", async () => {
    const { alice, bob, context } = await setup();

    try {
      const encrypted = await encryptInboxMessage(
        "Read this once.",
        context,
        alice.keys,
      );

      expect(encrypted.version).toBe(2);
      await expect(
        decryptInboxMessage(encrypted, context, bob.keys),
      ).resolves.toBe("Read this once.");
    } finally {
      clearInboxKeys(alice.keys);
      clearInboxKeys(bob.keys);
    }
  });

  it("rejects changing view-once into an ordinary message", async () => {
    const { alice, bob, context } = await setup();

    try {
      const encrypted = await encryptInboxMessage(
        "Read this once.",
        context,
        alice.keys,
      );

      await expect(
        decryptInboxMessage(
          encrypted,
          { ...context, viewOnce: false },
          bob.keys,
        ),
      ).rejects.toThrow();

      // Changing the outer version too must not bypass the check.
      await expect(
        decryptInboxMessage(
          { ...encrypted, version: 1 },
          { ...context, viewOnce: false },
          bob.keys,
        ),
      ).rejects.toThrow();
    } finally {
      clearInboxKeys(alice.keys);
      clearInboxKeys(bob.keys);
    }
  });

  it("preserves ordinary version-one messages", async () => {
    const { alice, bob, context } = await setup();

    try {
      const ordinaryContext = { ...context, viewOnce: false };
      const encrypted = await encryptInboxMessage(
        "Keep this message.",
        ordinaryContext,
        alice.keys,
      );

      expect(encrypted.version).toBe(1);
      await expect(
        decryptInboxMessage(encrypted, ordinaryContext, bob.keys),
      ).resolves.toBe("Keep this message.");

      await expect(
        decryptInboxMessage(encrypted, context, bob.keys),
      ).rejects.toThrow();
    } finally {
      clearInboxKeys(alice.keys);
      clearInboxKeys(bob.keys);
    }
  });
});
