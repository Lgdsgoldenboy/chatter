import sodium from "libsodium-wrappers";

export type InboxKeyBackup = {
  version: 1;
  ownerId: string;
  publicKey: string;
  nonce: string;
  ciphertext: string;
};

export type UnlockedInboxKeys = {
  ownerId: string;
  publicKey: string;
  privateKey: Uint8Array;
};

function validateOwner(ownerId: string) {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(ownerId)) {
    throw new Error("Invalid account.");
  }
}

function encode(value: Uint8Array) {
  return sodium.to_base64(value, sodium.base64_variants.URLSAFE_NO_PADDING);
}

function decode(value: string, expectedLength?: number) {
  if (typeof value !== "string" || value.length > 4096) {
    throw new Error("Invalid encoded key data.");
  }

  const bytes = sodium.from_base64(
    value,
    sodium.base64_variants.URLSAFE_NO_PADDING,
  );

  if (expectedLength !== undefined && bytes.length !== expectedLength) {
    throw new Error("Invalid key length.");
  }

  return bytes;
}

export async function createInboxKeys(ownerId: string): Promise<{
  keys: UnlockedInboxKeys;
  backup: InboxKeyBackup;
  recoveryCode: string;
}> {
  await sodium.ready;
  validateOwner(ownerId);

  const seed = sodium.randombytes_buf(sodium.crypto_box_SEEDBYTES);
  const recoveryKey = sodium.randombytes_buf(sodium.crypto_secretbox_KEYBYTES);

  let payload: Uint8Array | undefined;

  try {
    const pair = sodium.crypto_box_seed_keypair(seed);
    const publicKey = encode(pair.publicKey);
    const nonce = sodium.randombytes_buf(sodium.crypto_secretbox_NONCEBYTES);

    payload = sodium.from_string(
      JSON.stringify({
        version: 1,
        ownerId,
        seed: encode(seed),
      }),
    );

    const ciphertext = sodium.crypto_secretbox_easy(
      payload,
      nonce,
      recoveryKey,
    );

    return {
      keys: {
        ownerId,
        publicKey,
        privateKey: pair.privateKey,
      },
      backup: {
        version: 1,
        ownerId,
        publicKey,
        nonce: encode(nonce),
        ciphertext: encode(ciphertext),
      },
      recoveryCode: encode(recoveryKey),
    };
  } finally {
    sodium.memzero(seed);
    sodium.memzero(recoveryKey);

    if (payload) sodium.memzero(payload);
  }
}

export async function unlockInboxKeys(
  expectedOwnerId: string,
  backup: InboxKeyBackup,
  recoveryCode: string,
): Promise<UnlockedInboxKeys> {
  await sodium.ready;
  validateOwner(expectedOwnerId);

  if (backup.version !== 1 || backup.ownerId !== expectedOwnerId) {
    throw new Error("This backup does not belong to this account.");
  }

  let recoveryKey: Uint8Array | undefined;
  let plaintext: Uint8Array | undefined;
  let seed: Uint8Array | undefined;
  let privateKey: Uint8Array | undefined;
  let succeeded = false;

  try {
    recoveryKey = decode(recoveryCode.trim(), sodium.crypto_secretbox_KEYBYTES);

    const nonce = decode(backup.nonce, sodium.crypto_secretbox_NONCEBYTES);

    const ciphertext = decode(backup.ciphertext);

    plaintext = sodium.crypto_secretbox_open_easy(
      ciphertext,
      nonce,
      recoveryKey,
    );

    const payload: unknown = JSON.parse(sodium.to_string(plaintext));

    if (
      typeof payload !== "object" ||
      payload === null ||
      !("version" in payload) ||
      payload.version !== 1 ||
      !("ownerId" in payload) ||
      payload.ownerId !== expectedOwnerId ||
      !("seed" in payload) ||
      typeof payload.seed !== "string"
    ) {
      throw new Error("Invalid recovery backup.");
    }

    seed = decode(payload.seed, sodium.crypto_box_SEEDBYTES);

    const pair = sodium.crypto_box_seed_keypair(seed);
    privateKey = pair.privateKey;

    const publicKey = encode(pair.publicKey);

    if (publicKey !== backup.publicKey) {
      throw new Error("The backup public key does not match.");
    }

    succeeded = true;

    return {
      ownerId: expectedOwnerId,
      publicKey,
      privateKey,
    };
  } catch {
    throw new Error("Couldn’t unlock this backup. Check your recovery code.");
  } finally {
    if (recoveryKey) sodium.memzero(recoveryKey);
    if (plaintext) sodium.memzero(plaintext);
    if (seed) sodium.memzero(seed);

    if (!succeeded && privateKey) {
      sodium.memzero(privateKey);
    }
  }
}

export async function inboxKeyFingerprint(publicKey: string) {
  await sodium.ready;

  const bytes = decode(publicKey, sodium.crypto_box_PUBLICKEYBYTES);
  const digest = sodium.crypto_generichash(32, bytes, null);

  return sodium
    .to_hex(digest)
    .match(/.{1,4}/g)!
    .join(" ");
}

export function clearInboxKeys(keys: UnlockedInboxKeys) {
  sodium.memzero(keys.privateKey);
}

export async function loadInboxDevice(
  ownerId: string,
  publicKey: string,
): Promise<UnlockedInboxKeys | null> {
  await sodium.ready;
  validateOwner(ownerId);

  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("chatter-inbox-device", 1);

    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains("keys")) {
        request.result.createObjectStore("keys");
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  let saved: UnlockedInboxKeys | undefined;

  try {
    saved = await new Promise<UnlockedInboxKeys | undefined>(
      (resolve, reject) => {
        const transaction = database.transaction("keys", "readonly");
        const request = transaction.objectStore("keys").get("current");

        transaction.oncomplete = () => resolve(request.result);
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      },
    );
  } finally {
    database.close();
  }

  if (!saved) return null;

  if (
    saved.ownerId !== ownerId ||
    saved.publicKey !== publicKey ||
    !(saved.privateKey instanceof Uint8Array) ||
    saved.privateKey.length !== sodium.crypto_box_SECRETKEYBYTES
  ) {
    if (saved.privateKey instanceof Uint8Array) {
      sodium.memzero(saved.privateKey);
    }
    return null;
  }

  const derivedPublicKey = encode(
    sodium.crypto_scalarmult_base(saved.privateKey),
  );

  if (derivedPublicKey !== publicKey) {
    sodium.memzero(saved.privateKey);
    throw new Error("Saved message access is invalid. Restore it again.");
  }

  return saved;
}
