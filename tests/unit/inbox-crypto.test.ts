import { describe, expect, it } from "vitest";
import sodium from "libsodium-wrappers";
import { createInboxKeys, clearInboxKeys } from "../../lib/inbox-keys";
import {
  encryptInboxMessage,
  decryptInboxMessage,
} from "../../lib/inbox-crypto";

async function fixture() {
  const alice = await createInboxKeys("alice");
  const bob = await createInboxKeys("bob");

  return {
    alice: alice.keys,
    bob: bob.keys,
    context: {
      messageId: "message-001",
      senderId: "alice",
      recipientId: "bob",
      senderPublicKey: alice.keys.publicKey,
      recipientPublicKey: bob.keys.publicKey,
    },
  };
}

describe("inbox message encryption", () => {
  it("allows both participants to read the message", async () => {
    const { alice, bob, context } = await fixture();

    try {
      const encrypted = await encryptInboxMessage(
        "Hello from Chatter 👋",
        context,
        alice,
      );

      expect(await decryptInboxMessage(encrypted, context, bob)).toBe(
        "Hello from Chatter 👋",
      );

      expect(await decryptInboxMessage(encrypted, context, alice)).toBe(
        "Hello from Chatter 👋",
      );

      expect(encrypted).not.toHaveProperty("text");
    } finally {
      clearInboxKeys(alice);
      clearInboxKeys(bob);
    }
  });

  it("rejects ciphertext tampering", async () => {
    const { alice, bob, context } = await fixture();

    try {
      const encrypted = await encryptInboxMessage(
        "Original message",
        context,
        alice,
      );

      const bytes = sodium.from_base64(
        encrypted.ciphertext,
        sodium.base64_variants.URLSAFE_NO_PADDING,
      );

      bytes[0] ^= 1;

      await expect(
        decryptInboxMessage(
          {
            ...encrypted,
            ciphertext: sodium.to_base64(
              bytes,
              sodium.base64_variants.URLSAFE_NO_PADDING,
            ),
          },
          context,
          bob,
        ),
      ).rejects.toThrow("Couldn’t authenticate");
    } finally {
      clearInboxKeys(alice);
      clearInboxKeys(bob);
    }
  });

  it("rejects moving ciphertext to another message ID", async () => {
    const { alice, bob, context } = await fixture();

    try {
      const encrypted = await encryptInboxMessage(
        "Bound to one message",
        context,
        alice,
      );

      await expect(
        decryptInboxMessage(
          encrypted,
          { ...context, messageId: "message-002" },
          bob,
        ),
      ).rejects.toThrow("Couldn’t authenticate");
    } finally {
      clearInboxKeys(alice);
      clearInboxKeys(bob);
    }
  });

  it("rejects keys from a third person", async () => {
    const { alice, bob, context } = await fixture();
    const charlie = await createInboxKeys("charlie");

    try {
      const encrypted = await encryptInboxMessage("For Bob", context, alice);

      await expect(
        decryptInboxMessage(encrypted, context, charlie.keys),
      ).rejects.toThrow("do not belong");
    } finally {
      clearInboxKeys(alice);
      clearInboxKeys(bob);
      clearInboxKeys(charlie.keys);
    }
  });

  it("rejects changing the recipient identity", async () => {
    const { alice, bob, context } = await fixture();

    try {
      const encrypted = await encryptInboxMessage(
        "For the original conversation",
        context,
        alice,
      );

      await expect(
        decryptInboxMessage(
          encrypted,
          { ...context, recipientId: "another-account" },
          alice,
        ),
      ).rejects.toThrow("Couldn’t authenticate");
    } finally {
      clearInboxKeys(alice);
      clearInboxKeys(bob);
    }
  });
});
