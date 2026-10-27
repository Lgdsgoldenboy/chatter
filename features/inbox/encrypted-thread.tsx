"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { getFirebaseAuth } from "@/lib/firebase";
import { authenticatedRequest } from "@/lib/inbox-client";
import type { InboxMessage } from "@/lib/inbox-client";
import { clearInboxKeys, unlockInboxKeys } from "@/lib/inbox-keys";
import type { InboxKeyBackup, UnlockedInboxKeys } from "@/lib/inbox-keys";
import { decryptInboxMessage, encryptInboxMessage } from "@/lib/inbox-crypto";
import type { EncryptedMessage, MessageContext } from "@/lib/inbox-crypto";

type Props = {
  peerId: string;
  messages: InboxMessage[];
  canSend: boolean;
  onSent: () => Promise<void>;
  onReport: (messageId: string) => void;
};

type PendingMessage = {
  text: string;
  context: MessageContext;
  encrypted: EncryptedMessage;
};

function verifiedPeerKey(ownerId: string, peerId: string) {
  return localStorage.getItem(
    `chatter:verified-inbox-key:v1:${ownerId}:${peerId}`,
  );
}

export default function EncryptedThread({
  peerId,
  messages,
  canSend,
  onSent,
  onReport,
}: Props) {
  const keys = useRef<UnlockedInboxKeys | null>(null);
  const pending = useRef<PendingMessage | null>(null);
  const active = useRef(false);
  const operation = useRef(0);
  const busyRef = useRef(false);

  const [unlocked, setUnlocked] = useState(false);
  const [code, setCode] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [readable, setReadable] = useState<Record<string, string>>({});
  const [viewOnce, setViewOnce] = useState(false);
  const [openedView, setOpenedView] = useState<{
    messageId: string;
    text: string;
  } | null>(null);
  const [consumedIds, setConsumedIds] = useState<string[]>([]);

  const uniqueMessages = useMemo(() => {
    const seen = new Set<string>();

    return messages.filter((message) => {
      if (seen.has(message.id)) return false;
      seen.add(message.id);
      return true;
    });
  }, [messages]);

  useEffect(() => {
    active.current = true;

    const unsubscribe = onAuthStateChanged(getFirebaseAuth(), (user) => {
      if (keys.current && keys.current.ownerId !== user?.uid) {
        operation.current += 1;
        clearInboxKeys(keys.current);
        keys.current = null;
        pending.current = null;
        setUnlocked(false);
        setReadable({});
        setOpenedView(null);
        setConsumedIds([]);
        setViewOnce(false);
        setCode("");
        setText("");
      }
    });

    return () => {
      active.current = false;
      operation.current += 1;
      unsubscribe();

      if (keys.current) clearInboxKeys(keys.current);
      keys.current = null;
      pending.current = null;
    };
  }, []);

  useEffect(() => {
    function clearHiddenMessage() {
      if (document.visibilityState !== "visible") {
        setOpenedView(null);
      }
    }

    function clearLeavingMessage() {
      setOpenedView(null);
    }

    document.addEventListener("visibilitychange", clearHiddenMessage);
    window.addEventListener("pagehide", clearLeavingMessage);

    return () => {
      document.removeEventListener("visibilitychange", clearHiddenMessage);
      window.removeEventListener("pagehide", clearLeavingMessage);
    };
  }, []);

  useEffect(() => {
    let current = true;

    async function decrypt() {
      const ownKeys = keys.current;
      if (!unlocked || !ownKeys) return;

      const result: Record<string, string> = {};

      for (const message of messages) {
        if (message.viewOnce || !message.encrypted || !message.context) {
          continue;
        }

        try {
          const context = message.context;
          const senderId = message.mine ? ownKeys.ownerId : peerId;
          const recipientId = message.mine ? peerId : ownKeys.ownerId;
          const otherKey = message.mine
            ? context.recipientPublicKey
            : context.senderPublicKey;

          if (
            context.messageId !== message.id ||
            context.senderId !== senderId ||
            context.recipientId !== recipientId ||
            verifiedPeerKey(ownKeys.ownerId, peerId) !== otherKey
          ) {
            throw new Error("Verify this person’s messaging key first.");
          }

          result[message.id] = await decryptInboxMessage(
            message.encrypted,
            context,
            ownKeys,
          );
        } catch (failure) {
          result[message.id] =
            failure instanceof Error
              ? failure.message
              : "Couldn’t decrypt this message.";
        }
      }

      if (
        current &&
        active.current &&
        keys.current === ownKeys &&
        getFirebaseAuth().currentUser?.uid === ownKeys.ownerId
      ) {
        setReadable(result);
      }
    }

    void decrypt();

    return () => {
      current = false;
    };
  }, [messages, peerId, unlocked]);

  async function unlock() {
    if (busyRef.current || !code.trim()) return;

    busyRef.current = true;
    setBusy(true);
    setError("");
    const version = ++operation.current;

    let restored: UnlockedInboxKeys | null = null;

    try {
      const auth = getFirebaseAuth();
      await auth.authStateReady();

      const uid = auth.currentUser?.uid;
      if (!uid) throw new Error("Please log in again.");

      const result = await authenticatedRequest<{
        backup: InboxKeyBackup | null;
      }>("/api/inbox/keys");

      if (!result.backup) {
        throw new Error("Set up your messaging keys first.");
      }

      restored = await unlockInboxKeys(uid, result.backup, code);

      if (
        !active.current ||
        operation.current !== version ||
        auth.currentUser?.uid !== uid
      ) {
        return;
      }

      if (keys.current) clearInboxKeys(keys.current);

      keys.current = restored;
      restored = null;

      setCode("");
      setUnlocked(true);
      setNotice("Inbox unlocked in this conversation.");
    } catch (failure) {
      if (active.current && operation.current === version) {
        setError(failure instanceof Error ? failure.message : "Unlock failed.");
      }
    } finally {
      if (restored) clearInboxKeys(restored);
      busyRef.current = false;
      if (active.current) setBusy(false);
    }
  }

  function lock() {
    if (busyRef.current) return;

    operation.current += 1;
    if (keys.current) clearInboxKeys(keys.current);
    keys.current = null;
    pending.current = null;

    setUnlocked(false);
    setReadable({});
    setOpenedView(null);
    setViewOnce(false);
    setCode("");
    setText("");
    setNotice("Inbox locked.");
    setError("");
  }

  async function send() {
    const ownKeys = keys.current;
    const value = text.trim();

    if (
      busyRef.current ||
      !ownKeys ||
      !value ||
      value.length > 2000 ||
      !canSend
    ) {
      return;
    }

    busyRef.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    const version = ++operation.current;

    try {
      if (getFirebaseAuth().currentUser?.uid !== ownKeys.ownerId) {
        throw new Error("Your account changed. Unlock the inbox again.");
      }

      const result = await authenticatedRequest<{
        own: { ownerId: string; publicKey: string | null };
        peer: { ownerId: string; publicKey: string | null };
      }>(`/api/inbox/keys/peer/${encodeURIComponent(peerId)}`);

      const peerKey = result.peer.publicKey;

      if (
        result.own.ownerId !== ownKeys.ownerId ||
        result.own.publicKey !== ownKeys.publicKey ||
        result.peer.ownerId !== peerId ||
        !peerKey
      ) {
        throw new Error("Messaging keys are unavailable or have changed.");
      }

      if (verifiedPeerKey(ownKeys.ownerId, peerId) !== peerKey) {
        throw new Error("Verify this person’s fingerprint before sending.");
      }

      if (
        !pending.current ||
        pending.current.text !== value ||
        pending.current.context.viewOnce !== viewOnce ||
        pending.current.context.recipientId !== peerId ||
        pending.current.context.senderPublicKey !== ownKeys.publicKey ||
        pending.current.context.recipientPublicKey !== peerKey
      ) {
        const context: MessageContext = {
          messageId: crypto.randomUUID(),
          senderId: ownKeys.ownerId,
          recipientId: peerId,
          senderPublicKey: ownKeys.publicKey,
          recipientPublicKey: peerKey,
          viewOnce,
        };

        const encrypted = await encryptInboxMessage(value, context, ownKeys);

        if (
          !active.current ||
          operation.current !== version ||
          keys.current !== ownKeys
        ) {
          return;
        }

        pending.current = { text: value, context, encrypted };
      }

      const message = pending.current;

      if (
        !message ||
        !active.current ||
        operation.current !== version ||
        keys.current !== ownKeys ||
        getFirebaseAuth().currentUser?.uid !== ownKeys.ownerId
      ) {
        return;
      }

      await authenticatedRequest("/api/inbox/encrypted", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          peerId,
          requestId: message.context.messageId,
          senderPublicKey: message.context.senderPublicKey,
          recipientPublicKey: message.context.recipientPublicKey,
          viewOnce: message.context.viewOnce === true,
          encrypted: message.encrypted,
        }),
      });

      if (!active.current || operation.current !== version) return;

      pending.current = null;
      setText("");
      setViewOnce(false);
      setNotice(
        message.context.viewOnce
          ? "View-once message sent."
          : "Encrypted message sent.",
      );

      try {
        await onSent();
      } catch {
        if (active.current) {
          setNotice("Message sent. Refresh the inbox to display it.");
        }
      }
    } catch (failure) {
      if (active.current && operation.current === version) {
        setError(
          failure instanceof Error ? failure.message : "Sending failed.",
        );
      }
    } finally {
      busyRef.current = false;
      if (active.current) setBusy(false);
    }
  }

  async function openOnce(message: InboxMessage) {
    const ownKeys = keys.current;
    const context = message.context;

    if (
      busyRef.current ||
      !ownKeys ||
      !unlocked ||
      !canSend ||
      message.mine ||
      !message.viewOnce ||
      message.opened ||
      consumedIds.includes(message.id)
    ) {
      return;
    }

    busyRef.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    setOpenedView(null);

    const version = ++operation.current;
    let released = false;

    function isCurrent() {
      if (!ownKeys) return false;

      return (
        active.current &&
        operation.current === version &&
        keys.current === ownKeys &&
        getFirebaseAuth().currentUser?.uid === ownKeys.ownerId
      );
    }

    try {
      if (
        !context ||
        context.viewOnce !== true ||
        context.messageId !== message.id ||
        context.senderId !== peerId ||
        context.recipientId !== ownKeys.ownerId ||
        context.recipientPublicKey !== ownKeys.publicKey ||
        verifiedPeerKey(ownKeys.ownerId, peerId) !== context.senderPublicKey
      ) {
        throw new Error(
          "Unlock your inbox and verify this person’s messaging key first.",
        );
      }

      if (!isCurrent() || document.visibilityState !== "visible") {
        return;
      }

      const result = await authenticatedRequest<{
        encrypted: EncryptedMessage;
        context: MessageContext;
      }>("/api/inbox/encrypted", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "open-once",
          peerId,
          messageId: message.id,
          senderPublicKey: context.senderPublicKey,
          recipientPublicKey: context.recipientPublicKey,
        }),
      });

      released = true;

      if (!isCurrent()) return;

      setConsumedIds((previous) =>
        previous.includes(message.id) ? previous : [...previous, message.id],
      );

      // Authenticate against the context already checked above,
      // rather than trusting replacement metadata in the response.
      const plaintext = await decryptInboxMessage(
        result.encrypted,
        context,
        ownKeys,
      );

      if (!isCurrent()) return;

      if (document.visibilityState !== "visible") {
        setNotice(
          "The message was consumed while this tab was hidden and cannot be reopened.",
        );
        return;
      }

      setOpenedView({
        messageId: message.id,
        text: plaintext,
      });
    } catch (failure) {
      if (isCurrent()) {
        const detail =
          failure instanceof Error
            ? failure.message
            : "Couldn’t open this message.";

        setError(
          released
            ? `${detail} The message was already consumed and cannot be reopened.`
            : `${detail} If the connection failed after release, the message may already be consumed.`,
        );
      }
    } finally {
      // Refresh metadata even after a failed response, because
      // the server may have committed before the connection failed.
      if (isCurrent()) {
        try {
          await onSent();
        } catch {
          if (isCurrent()) {
            setNotice(
              "Refresh the inbox to update the message’s opened status.",
            );
          }
        }
      }

      busyRef.current = false;
      if (active.current) setBusy(false);
    }
  }

  return (
    <div className="mt-6">
      {error && (
        <p role="alert" className="mb-4 text-sm text-danger">
          {error}
        </p>
      )}

      {notice && (
        <p role="status" className="mb-4 text-sm text-primary">
          {notice}
        </p>
      )}

      {!unlocked ? (
        <form
          className="space-y-3 rounded-lg border border-border p-4"
          onSubmit={(event) => {
            event.preventDefault();
            void unlock();
          }}
        >
          <label className="block">
            <span className="form-label">Recovery code</span>
            <input
              type="password"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              disabled={busy}
              autoComplete="off"
              spellCheck={false}
              className="form-input mt-2"
            />
          </label>

          <div className="flex flex-wrap items-center gap-4">
            <button
              type="submit"
              disabled={busy || !code.trim()}
              className="button-primary disabled:opacity-50"
            >
              Unlock inbox
            </button>

            <Link
              href="/inbox/security"
              className="text-sm text-primary underline"
            >
              Set up messaging keys
            </Link>
          </div>
        </form>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={lock}
          className="button-secondary"
        >
          Lock inbox
        </button>
      )}

      {openedView && (
        <section
          aria-label="Opened view-once message"
          className="mt-6 rounded-lg border border-primary bg-surface p-5"
        >
          <div className="flex items-center justify-between gap-4">
            <h3 className="font-semibold">View-once message</h3>

            <button
              type="button"
              onClick={() => setOpenedView(null)}
              className="button-secondary"
            >
              Close message
            </button>
          </div>

          <p className="mt-2 text-sm text-muted">
            Closing this message or hiding this tab removes it from view. It
            cannot be reopened.
          </p>

          <p
            role="status"
            className="mt-5 whitespace-pre-wrap break-words [overflow-wrap:anywhere]"
          >
            {openedView.text}
          </p>
        </section>
      )}

      <div className="my-6 max-h-[420px] space-y-3 overflow-y-auto">
        {uniqueMessages.length === 0 && (
          <p className="text-muted">Start the conversation.</p>
        )}

        {uniqueMessages.map((message) => {
          const consumed =
            message.opened === true || consumedIds.includes(message.id);

          return (
            <article
              key={`${message.id}-${message.mine ? "mine" : "peer"}`}
              className={`max-w-[90%] rounded-lg p-3 ${
                message.mine
                  ? "ml-auto bg-primary text-primary-foreground"
                  : "bg-surface-muted"
              }`}
            >
              <p className="mb-1 text-xs">
                {message.mine ? "You" : "Them"}
                {" · "}
                {message.viewOnce
                  ? "Encrypted · View once"
                  : message.encrypted
                    ? "Encrypted"
                    : "Older message · unencrypted"}
              </p>

              {message.viewOnce ? (
                <div className="space-y-3">
                  <p>
                    {consumed
                      ? "This message has been opened."
                      : message.mine
                        ? "View-once message sent."
                        : "Open this message once."}
                  </p>

                  {!message.mine && !consumed && (
                    <>
                      <p className="text-xs">
                        Opening consumes the message, even if the connection
                        fails afterward.
                      </p>

                      <button
                        type="button"
                        disabled={busy || !unlocked || !canSend}
                        onClick={() => void openOnce(message)}
                        className="button-secondary disabled:opacity-50"
                      >
                        {busy ? "Please wait…" : "Open once"}
                      </button>

                      {!unlocked && (
                        <p className="text-xs">Unlock your inbox first.</p>
                      )}
                    </>
                  )}
                </div>
              ) : (
                <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                  {message.encrypted
                    ? unlocked
                      ? readable[message.id] || "Decrypting…"
                      : "Unlock your inbox to read this message."
                    : message.text}
                </p>
              )}

              {!message.mine && !message.encrypted && !message.viewOnce && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onReport(message.id)}
                  className="mt-3 text-xs underline"
                >
                  Report message
                </button>
              )}
            </article>
          );
        })}
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <label className="block">
          <span className="form-label">Your message</span>
          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            disabled={busy || !unlocked || !canSend}
            maxLength={2000}
            rows={4}
            className="form-input mt-2"
          />
        </label>

        <label className="mt-4 flex items-start gap-3">
          <input
            type="checkbox"
            checked={viewOnce}
            onChange={(event) => setViewOnce(event.target.checked)}
            disabled={busy || !unlocked || !canSend}
            className="mt-1 size-4 accent-primary"
          />

          <span>
            <span className="block text-sm font-medium">View once</span>
            <span className="mt-1 block text-xs text-muted">
              The recipient can open this message once. You cannot reopen it
              after sending.
            </span>
          </span>
        </label>

        <button
          type="submit"
          disabled={busy || !unlocked || !canSend || !text.trim()}
          className="button-primary mt-3 disabled:opacity-50"
        >
          {busy ? "Please wait…" : viewOnce ? "Send once" : "Send"}
        </button>
      </form>
    </div>
  );
}
