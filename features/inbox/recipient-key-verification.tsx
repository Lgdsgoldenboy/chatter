"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { authenticatedRequest } from "@/lib/inbox-client";
import { inboxKeyFingerprint } from "@/lib/inbox-keys";
import { getFirebaseAuth } from "@/lib/firebase";

type PublicKeys = {
  own: {
    ownerId: string;
    publicKey: string | null;
  };
  peer: {
    ownerId: string;
    publicKey: string | null;
  };
};

type Verification = {
  ownerId: string;
  peerId: string;
  publicKey: string;
  ownFingerprint: string;
  peerFingerprint: string;
  verified: boolean;
  changed: boolean;
};

function storageKey(ownerId: string, peerId: string) {
  return `chatter:verified-inbox-key:v1:${ownerId}:${peerId}`;
}

function normalizeFingerprint(value: string) {
  return value.replace(/\s+/g, "").toLowerCase();
}

export default function RecipientKeyVerification({
  peerId,
}: {
  peerId: string;
}) {
  const [details, setDetails] = useState<Verification | null>(null);
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [missing, setMissing] = useState("");
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const result = await authenticatedRequest<PublicKeys>(
          `/api/inbox/keys/peer/${encodeURIComponent(peerId)}`,
        );

        if (!active) return;

        if (!result.own.publicKey || !result.peer.publicKey) {
          setMissing(
            !result.own.publicKey
              ? "Set up your messaging keys first."
              : "This person has not set up their messaging keys yet.",
          );
          return;
        }

        const [ownFingerprint, peerFingerprint] = await Promise.all([
          inboxKeyFingerprint(result.own.publicKey),
          inboxKeyFingerprint(result.peer.publicKey),
        ]);

        if (
          !active ||
          getFirebaseAuth().currentUser?.uid !== result.own.ownerId
        ) {
          return;
        }

        const savedKey = localStorage.getItem(
          storageKey(result.own.ownerId, peerId),
        );

        setDetails({
          ownerId: result.own.ownerId,
          peerId,
          publicKey: result.peer.publicKey,
          ownFingerprint,
          peerFingerprint,
          verified: savedKey === result.peer.publicKey,
          changed: savedKey !== null && savedKey !== result.peer.publicKey,
        });
      } catch (failure) {
        if (active) {
          setError(
            failure instanceof Error
              ? failure.message
              : "Couldn’t load messaging keys.",
          );
        }
      }
    }

    void load();

    return () => {
      active = false;
    };
  }, [peerId, revision]);

  function verify() {
    if (!details || details.peerId !== peerId) return;

    if (getFirebaseAuth().currentUser?.uid !== details.ownerId) {
      setError("Your account changed. Refresh the page.");
      return;
    }

    if (
      normalizeFingerprint(confirmation) !==
      normalizeFingerprint(details.peerFingerprint)
    ) {
      setError("The fingerprints do not match.");
      return;
    }

    try {
      localStorage.setItem(
        storageKey(details.ownerId, peerId),
        details.publicKey,
      );

      setDetails({
        ...details,
        verified: true,
        changed: false,
      });
      setConfirmation("");
      setError("");
    } catch {
      setError(
        "This browser couldn’t save the verification. Check its storage settings.",
      );
    }
  }

  function refresh() {
    setDetails(null);
    setConfirmation("");
    setError("");
    setMissing("");
    setRevision((value) => value + 1);
  }

  return (
    <details className="mt-5 rounded-lg border border-border p-4">
      <summary className="cursor-pointer font-medium">
        Verify messaging keys
      </summary>

      <p className="mt-3 text-sm text-muted">
        Compare fingerprints with this person through a trusted channel. Never
        share your recovery code.
      </p>

      {error && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      )}

      {missing && (
        <div className="mt-3 text-sm">
          <p>{missing}</p>
          <Link
            href="/inbox/security"
            className="mt-2 inline-block text-primary underline"
          >
            Your messaging key settings
          </Link>
        </div>
      )}

      {!details && !error && !missing && (
        <p role="status" className="mt-3 text-sm text-muted">
          Loading fingerprints…
        </p>
      )}

      {details?.peerId === peerId && (
        <div className="mt-4 space-y-4">
          <div>
            <p className="text-sm font-medium">Your fingerprint</p>
            <code className="mt-2 block select-all break-all rounded-md bg-surface-muted p-3 text-xs">
              {details.ownFingerprint}
            </code>
            <p className="mt-2 text-xs text-muted">
              Share this fingerprint with the other person.
            </p>
          </div>

          <div>
            <p className="text-sm font-medium">This person’s fingerprint</p>
            <code className="mt-2 block break-all rounded-md bg-surface-muted p-3 text-xs">
              {details.peerFingerprint}
            </code>
          </div>

          {details.changed && (
            <p role="alert" className="text-sm text-danger">
              This key differs from the one previously verified. Confirm the new
              fingerprint with this person before trusting it.
            </p>
          )}

          {details.verified ? (
            <p role="status" className="text-sm text-primary">
              Public key verified in this browser.
            </p>
          ) : (
            <form
              className="space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                verify();
              }}
            >
              <label className="block">
                <span className="form-label">
                  Fingerprint received from this person
                </span>
                <textarea
                  value={confirmation}
                  onChange={(event) => setConfirmation(event.target.value)}
                  rows={3}
                  maxLength={200}
                  spellCheck={false}
                  className="form-input mt-2"
                />
              </label>

              <p className="text-xs text-muted">
                Ask them for the “Your fingerprint” value shown on their screen.
                Copying the fingerprint from this page alone does not verify
                their identity.
              </p>

              <button
                type="submit"
                disabled={!confirmation.trim()}
                className="button-secondary disabled:opacity-50"
              >
                Confirm fingerprint
              </button>
            </form>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={refresh}
        className="mt-4 text-sm underline"
      >
        Refresh keys
      </button>
    </details>
  );
}
