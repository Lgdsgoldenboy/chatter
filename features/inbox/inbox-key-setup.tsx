"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { authenticatedRequest } from "@/lib/inbox-client";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  clearInboxKeys,
  createInboxKeys,
  unlockInboxKeys,
} from "@/lib/inbox-keys";
import type { InboxKeyBackup } from "@/lib/inbox-keys";

type PendingSetup = {
  backup: InboxKeyBackup;
  recoveryCode: string;
};

const deviceDatabaseName = "chatter-inbox-device";
const deviceStoreName = "keys";
const deviceRecordKey = "current";

function openDeviceDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(deviceDatabaseName, 1);

    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(deviceStoreName)) {
        request.result.createObjectStore(deviceStoreName);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function rememberInboxDevice(
  keys: Awaited<ReturnType<typeof unlockInboxKeys>>,
) {
  const database = await openDeviceDatabase();
  await new Promise<void>((resolve, reject) => {
    const request = database
      .transaction(deviceStoreName, "readwrite")
      .objectStore(deviceStoreName)
      .put(keys, deviceRecordKey);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
  database.close();
}

async function forgetInboxDevice(_uid: string) {
  const database = await openDeviceDatabase();
  await new Promise<void>((resolve, reject) => {
    const request = database
      .transaction(deviceStoreName, "readwrite")
      .objectStore(deviceStoreName)
      .delete(deviceRecordKey);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
  database.close();
}

export default function InboxKeySetup() {
  const [backup, setBackup] = useState<InboxKeyBackup | null>(null);
  const [pending, setPending] = useState<PendingSetup | null>(null);
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(true);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const mounted = useRef(false);
  const locked = useRef(false);

  useEffect(() => {
    mounted.current = true;
    let active = true;

    async function load() {
      try {
        const result = await authenticatedRequest<{
          backup: InboxKeyBackup | null;
        }>("/api/inbox/keys");

        if (active) {
          setBackup(result.backup);
          setReady(true);
        }
      } catch (failure) {
        if (active) {
          setError(
            failure instanceof Error
              ? failure.message
              : "Couldn’t load key settings.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();

    return () => {
      active = false;
      mounted.current = false;
    };
  }, []);

  async function beginSetup() {
    if (locked.current || !ready || backup) return;

    locked.current = true;
    setBusy(true);
    setError("");
    setNotice("");

    try {
      const auth = getFirebaseAuth();
      await auth.authStateReady();

      const userId = auth.currentUser?.uid;
      if (!userId) throw new Error("Please log in again.");

      const created = await createInboxKeys(userId);

      try {
        if (!mounted.current) return;

        if (auth.currentUser?.uid !== userId) {
          throw new Error("Your account changed. Refresh the page.");
        }

        setPending({
          backup: created.backup,
          recoveryCode: created.recoveryCode,
        });
        setCode("");
      } finally {
        clearInboxKeys(created.keys);
      }
    } catch (failure) {
      if (mounted.current) {
        setError(
          failure instanceof Error
            ? failure.message
            : "Couldn’t create messaging keys.",
        );
      }
    } finally {
      locked.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  async function saveSetup() {
    if (locked.current || !pending || code.trim() !== pending.recoveryCode) {
      return;
    }

    locked.current = true;
    setBusy(true);
    setError("");

    try {
      await authenticatedRequest("/api/inbox/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pending.backup),
      });

      if (!mounted.current) return;

      const uid = getFirebaseAuth().currentUser?.uid;
      if (!uid || uid !== pending.backup.ownerId)
        throw new Error("Your account changed.");
      const restored = await unlockInboxKeys(
        uid,
        pending.backup,
        pending.recoveryCode,
      );
      try {
        await rememberInboxDevice(restored);
      } finally {
        clearInboxKeys(restored);
      }
      setBackup(pending.backup);
      setPending(null);
      setCode("");
      setNotice("Messages are ready on this browser.");
    } catch (failure) {
      if (mounted.current) {
        setError(
          failure instanceof Error
            ? failure.message
            : "Couldn’t save the backup.",
        );
      }
    } finally {
      locked.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  async function verifyRecovery() {
    if (locked.current || !backup || !code.trim()) return;

    locked.current = true;
    setBusy(true);
    setError("");
    setNotice("");

    try {
      const auth = getFirebaseAuth();
      await auth.authStateReady();

      const uid = auth.currentUser?.uid;
      if (!uid) throw new Error("Please log in again.");

      const keys = await unlockInboxKeys(uid, backup, code);

      try {
        if (!mounted.current) return;

        if (auth.currentUser?.uid !== uid) {
          throw new Error("Your account changed. Refresh the page.");
        }

        await rememberInboxDevice(keys);
        setCode("");
        setNotice("Messages are ready on this browser. Return to your inbox.");
      } finally {
        clearInboxKeys(keys);
      }
    } catch (failure) {
      if (mounted.current) {
        setError(
          failure instanceof Error
            ? failure.message
            : "Couldn’t verify recovery.",
        );
      }
    } finally {
      locked.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border border-border bg-surface p-5">
      <h2 className="text-2xl">Message recovery</h2>

      <p className="mt-3 text-sm text-muted">
        Set up message access once on this browser. Your recovery code is not
        saved here. Only do this on a browser you trust.
      </p>

      {loading && (
        <p role="status" className="mt-4">
          Loading key settings…
        </p>
      )}

      {error && (
        <p role="alert" className="mt-4 text-sm text-danger">
          {error}
        </p>
      )}

      {notice && (
        <p role="status" className="mt-4 text-sm text-primary">
          {notice}
        </p>
      )}

      {ready && !backup && !pending && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void beginSetup()}
          className="button-primary mt-5"
        >
          {busy ? "Creating keys…" : "Set up messages"}
        </button>
      )}

      {pending && (
        <form
          className="mt-5 space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void saveSetup();
          }}
        >
          <p className="text-sm">
            Save this recovery code in your password manager before continuing.
            Chatter cannot recover it for you.
          </p>

          <code className="block select-all break-all rounded-md bg-surface-muted p-4">
            {pending.recoveryCode}
          </code>

          <label className="block">
            <span className="form-label">
              Paste your saved recovery code to confirm
            </span>
            <input
              type="password"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              autoComplete="off"
              spellCheck={false}
              disabled={busy}
              className="form-input mt-2"
            />
          </label>

          <button
            type="submit"
            disabled={busy || code.trim() !== pending.recoveryCode}
            className="button-primary disabled:opacity-50"
          >
            {busy ? "Saving…" : "Finish setup"}
          </button>
        </form>
      )}

      {ready && backup && (
        <form
          className="mt-5 space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void verifyRecovery();
          }}
        >
          <p className="text-sm text-muted">
            Your encrypted backup is saved. Verify that your recovery code can
            restore it.
          </p>

          <label className="block">
            <span className="form-label">Recovery code</span>
            <input
              type="password"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              autoComplete="off"
              spellCheck={false}
              disabled={busy}
              className="form-input mt-2"
            />
          </label>

          <button
            type="submit"
            disabled={busy || !code.trim()}
            className="button-secondary disabled:opacity-50"
          >
            {busy ? "Verifying…" : "Restore on this browser"}
          </button>
        </form>
      )}
      <div className="mt-6 flex flex-wrap gap-4">
        <Link href="/inbox" className="button-primary">
          Back to messages
        </Link>
        {backup && (
          <button
            type="button"
            className="button-secondary"
            disabled={busy}
            onClick={async () => {
              const uid = getFirebaseAuth().currentUser?.uid;
              if (
                !uid ||
                !window.confirm(
                  "Remove saved message access from this browser? You will need your recovery code to restore it.",
                )
              )
                return;
              setBusy(true);
              try {
                await forgetInboxDevice(uid);
                setNotice("Saved message access removed from this browser.");
              } catch (error) {
                setError(
                  error instanceof Error
                    ? error.message
                    : "Could not remove device access.",
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            Forget this browser
          </button>
        )}
      </div>
    </section>
  );
}
