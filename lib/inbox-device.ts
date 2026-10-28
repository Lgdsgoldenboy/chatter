"use client";

import { getFirebaseAuth } from "@/lib/firebase";
import type { UnlockedInboxKeys } from "@/lib/inbox-keys";

type DeviceRecord = {
  ownerId: string;
  publicKey: string;
  wrappingKey: CryptoKey;
  iv: Uint8Array<ArrayBuffer>;
  ciphertext: ArrayBuffer;
};
function assertOwner(uid: string) {
  if (getFirebaseAuth().currentUser?.uid !== uid)
    throw new Error("Your account changed. Please sign in again.");
}
async function openDatabase(): Promise<IDBDatabase> {
  if (!window.isSecureContext || !window.indexedDB)
    throw new Error(
      "This browser cannot remember message access. Use HTTPS and enable browser storage.",
    );
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("chatter-message-device-v1", 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("accounts");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () =>
      reject(new Error("Close other Chatter tabs and try again."));
  });
}
function aad(ownerId: string, publicKey: string) {
  return new TextEncoder().encode(JSON.stringify([ownerId, publicKey]));
}
export async function rememberInboxDevice(keys: UnlockedInboxKeys) {
  assertOwner(keys.ownerId);
  const wrappingKey = await crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new Uint8Array(keys.privateKey);
  let ciphertext: ArrayBuffer;
  try {
    ciphertext = await crypto.subtle.encrypt(
      {
        name: "AES-GCM",
        iv,
        additionalData: aad(keys.ownerId, keys.publicKey),
      },
      wrappingKey,
      plaintext,
    );
  } finally {
    plaintext.fill(0);
  }
  assertOwner(keys.ownerId);
  const db = await openDatabase();
  try {
    assertOwner(keys.ownerId);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("accounts", "readwrite");
      tx.objectStore("accounts").put(
        {
          ownerId: keys.ownerId,
          publicKey: keys.publicKey,
          wrappingKey,
          iv,
          ciphertext,
        } satisfies DeviceRecord,
        keys.ownerId,
      );
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
  assertOwner(keys.ownerId);
}
export async function loadInboxDevice(
  ownerId: string,
  publicKey: string,
): Promise<UnlockedInboxKeys | null> {
  assertOwner(ownerId);
  const db = await openDatabase();
  let record: DeviceRecord | undefined;
  try {
    record = await new Promise((resolve, reject) => {
      const request = db
        .transaction("accounts", "readonly")
        .objectStore("accounts")
        .get(ownerId);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
  if (!record) return null;
  if (record.ownerId !== ownerId || record.publicKey !== publicKey)
    throw new Error("Restore message access for this account in settings.");
  const privateKey = new Uint8Array(
    await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: record.iv,
        additionalData: aad(ownerId, publicKey),
      },
      record.wrappingKey,
      record.ciphertext,
    ),
  );
  try {
    assertOwner(ownerId);
    if (privateKey.length !== 32)
      throw new Error("Invalid saved message access.");
  } catch (error) {
    privateKey.fill(0);
    throw error;
  }
  return { ownerId, publicKey, privateKey };
}
export async function forgetInboxDevice(ownerId: string) {
  assertOwner(ownerId);
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("accounts", "readwrite");
      tx.objectStore("accounts").delete(ownerId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
  window.dispatchEvent(new Event("chatter:device-forgotten"));
}
// First-use pinning removes mandatory fingerprint entry. A previously saved
// or manually verified key is never silently replaced.
export function trustInboxPeer(
  ownerId: string,
  peerId: string,
  publicKey: string,
) {
  assertOwner(ownerId);
  const key = `chatter:verified-inbox-key:v1:${ownerId}:${peerId}`;
  const previous = localStorage.getItem(key);
  if (previous && previous !== publicKey)
    throw new Error(
      "This person's message identity changed. Review it in conversation settings before continuing.",
    );
  if (!previous) localStorage.setItem(key, publicKey);
}
