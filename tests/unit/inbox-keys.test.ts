import { describe, expect, it } from "vitest";
import sodium from "libsodium-wrappers";
import {
  clearInboxKeys,
  createInboxKeys,
  inboxKeyFingerprint,
  unlockInboxKeys,
} from "../../lib/inbox-keys";

describe("inbox key recovery", () => {
  it("recovers the same keys using the recovery code", async () => {
    const created = await createInboxKeys("reader-a");

    const restored = await unlockInboxKeys(
      "reader-a",
      created.backup,
      created.recoveryCode,
    );

    try {
      expect(restored.publicKey).toBe(created.keys.publicKey);
      expect(Array.from(restored.privateKey)).toEqual(
        Array.from(created.keys.privateKey),
      );

      expect(await inboxKeyFingerprint(restored.publicKey)).toBe(
        await inboxKeyFingerprint(created.keys.publicKey),
      );
    } finally {
      clearInboxKeys(created.keys);
      clearInboxKeys(restored);
    }
  });

  it("rejects another recovery code", async () => {
    const first = await createInboxKeys("reader-a");
    const second = await createInboxKeys("reader-b");

    try {
      await expect(
        unlockInboxKeys("reader-a", first.backup, second.recoveryCode),
      ).rejects.toThrow("Couldn’t unlock");
    } finally {
      clearInboxKeys(first.keys);
      clearInboxKeys(second.keys);
    }
  });

  it("rejects use by another account", async () => {
    const created = await createInboxKeys("reader-a");

    try {
      await expect(
        unlockInboxKeys("reader-b", created.backup, created.recoveryCode),
      ).rejects.toThrow("does not belong");
    } finally {
      clearInboxKeys(created.keys);
    }
  });

  it("rejects a modified encrypted backup", async () => {
    const created = await createInboxKeys("reader-a");

    const ciphertext = sodium.from_base64(
      created.backup.ciphertext,
      sodium.base64_variants.URLSAFE_NO_PADDING,
    );

    ciphertext[0] ^= 1;

    try {
      await expect(
        unlockInboxKeys(
          "reader-a",
          {
            ...created.backup,
            ciphertext: sodium.to_base64(
              ciphertext,
              sodium.base64_variants.URLSAFE_NO_PADDING,
            ),
          },
          created.recoveryCode,
        ),
      ).rejects.toThrow("Couldn’t unlock");
    } finally {
      clearInboxKeys(created.keys);
    }
  });

  it("rejects a substituted public key", async () => {
    const first = await createInboxKeys("reader-a");
    const second = await createInboxKeys("reader-b");

    try {
      await expect(
        unlockInboxKeys(
          "reader-a",
          {
            ...first.backup,
            publicKey: second.keys.publicKey,
          },
          first.recoveryCode,
        ),
      ).rejects.toThrow("Couldn’t unlock");
    } finally {
      clearInboxKeys(first.keys);
      clearInboxKeys(second.keys);
    }
  });
});
