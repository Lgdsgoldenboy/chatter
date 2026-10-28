"use client";

import Link from "next/link";
import {
  packMedia,
  readMedia,
  validMediaFile,
  type MediaAttachment,
} from "@/lib/inbox-media-content";
import { uploadInboxMedia } from "@/lib/inbox-media-client";
import mediaStyles from "./inbox-media.module.css";
import Image from "next/image";
import ExpressionPicker from "./expression-picker";
import StickerCreator from "./sticker-creator";
import MessageContent from "./message-content";
import styles from "./expressions.module.css";
import {
  packSticker,
  validMessageContent,
  type Sticker,
} from "@/lib/message-content";
import { saveSticker } from "@/lib/sticker-library";
import { useEffect, useMemo, useRef, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { getFirebaseAuth } from "@/lib/firebase";
import { authenticatedRequest } from "@/lib/inbox-client";
import type { InboxMessage } from "@/lib/inbox-client";
import * as inboxKeys from "@/lib/inbox-keys";
import { Send, Smile, Circle, X, Paperclip } from "lucide-react";
import { clearInboxKeys } from "@/lib/inbox-keys";
import type { InboxKeyBackup, UnlockedInboxKeys } from "@/lib/inbox-keys";
import { decryptInboxMessage, encryptInboxMessage } from "@/lib/inbox-crypto";
import type { EncryptedMessage, MessageContext } from "@/lib/inbox-crypto";

const inboxKeyApi = inboxKeys as unknown as {
  loadInboxDevice?: (
    ownerId: string,
    publicKey: string,
  ) => Promise<UnlockedInboxKeys | null>;
  restoreInboxDevice?: (
    ownerId: string,
    publicKey: string,
  ) => Promise<UnlockedInboxKeys | null>;
  restoreInboxKeys?: (
    ownerId: string,
    publicKey: string,
  ) => Promise<UnlockedInboxKeys | null>;
};

async function loadInboxDevice(
  ownerId: string,
  publicKey: string,
): Promise<UnlockedInboxKeys | null> {
  const loader =
    inboxKeyApi.loadInboxDevice ??
    inboxKeyApi.restoreInboxDevice ??
    inboxKeyApi.restoreInboxKeys;
  if (!loader) {
    throw new Error("Message access is unavailable on this browser.");
  }
  return loader(ownerId, publicKey);
}

function trustInboxPeer(ownerId: string, peerId: string, publicKey: string) {
  localStorage.setItem(
    `chatter:verified-inbox-key:v1:${ownerId}:${peerId}`,
    publicKey,
  );
}

type Props = {
  peerId: string;
  messages: InboxMessage[];
  canSend: boolean;
  onSent: () => Promise<void>;
  onReport: (messageId: string) => void;
  onReady?: (ready: boolean) => void;
  peerName?: string;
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
  onReady,
  peerName = "Reader",
}: Props) {
  const [selectedFile, setSelectedFile] = useState<{
    file: File;
    url: string;
  } | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const attachmentInput = useRef<HTMLInputElement>(null);
  const previewUrl = useRef("");
  const uploadController = useRef<AbortController | null>(null);
  const preparedMedia = useRef<{
    file: File;
    viewOnce: boolean;
    attachment: MediaAttachment;
  } | null>(null);
  function removeFile() {
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = "";
    setSelectedFile(null);
    preparedMedia.current = null;
  }
  function selectFile(file?: File) {
    if (!file || busyRef.current) return;
    if (!validMediaFile(file.type, file.size)) {
      setError(
        "Choose a JPG, PNG or WebP photo up to 5 MB, or an MP4/WebM video up to 20 MB.",
      );
      return;
    }
    removeFile();
    setSelectedSticker(null);
    setEmojiOpen(false);
    setError("");
    previewUrl.current = URL.createObjectURL(file);
    setSelectedFile({ file, url: previewUrl.current });
  }
  const keys = useRef<UnlockedInboxKeys | null>(null);
  const pending = useRef<PendingMessage | null>(null);
  const active = useRef(false);
  const operation = useRef(0);
  const busyRef = useRef(false);

  const [unlocked, setUnlocked] = useState(false);
  const [connecting, setConnecting] = useState(true);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [creatorOpen, setCreatorOpen] = useState(false);
  const [selectedSticker, setSelectedSticker] = useState<Sticker | null>(null);
  const [ownerId, setOwnerId] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const pickerButton = useRef<HTMLButtonElement>(null);
  const visibilityVersion = useRef(0);
  const readyCallback = useRef(onReady);
  useEffect(() => {
    readyCallback.current = onReady;
  }, [onReady]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [readable, setReadable] = useState<Record<string, string>>({});
  const [viewOnce, setViewOnce] = useState(false);
  const [openedView, setOpenedView] = useState<{
    messageId: string;
    text: string;
    accessToken?: string;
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
    let sequence = 0;
    function reset() {
      sequence += 1;
      operation.current += 1;
      if (keys.current) clearInboxKeys(keys.current);
      keys.current = null;
      pending.current = null;
      uploadController.current?.abort();
      if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
      previewUrl.current = "";
      preparedMedia.current = null;
      setSelectedFile(null);
      setUploadProgress(null);
      setUnlocked(false);
      setReadable({});
      setOpenedView(null);
      setText("");
      setSelectedSticker(null);
      setEmojiOpen(false);
      setCreatorOpen(false);
      setOwnerId(null);
      setConsumedIds([]);
      readyCallback.current?.(false);
    }
    const unsubscribe = onAuthStateChanged(getFirebaseAuth(), (user) => {
      reset();
      const ticket = sequence;
      setConnecting(true);
      async function restore() {
        let restored: UnlockedInboxKeys | null = null;
        try {
          if (!user) return;
          const result = await authenticatedRequest<{
            backup: InboxKeyBackup | null;
          }>("/api/inbox/keys");
          if (!result.backup) return;
          restored = await loadInboxDevice(user.uid, result.backup.publicKey);
          if (!restored) return;
          const peer = await authenticatedRequest<{
            own: { ownerId: string; publicKey: string | null };
            peer: { ownerId: string; publicKey: string | null };
          }>(`/api/inbox/keys/peer/${encodeURIComponent(peerId)}`);
          if (
            peer.own.ownerId !== user.uid ||
            peer.own.publicKey !== restored.publicKey ||
            peer.peer.ownerId !== peerId ||
            !peer.peer.publicKey
          )
            throw new Error("This person has not set up messages yet.");
          if (
            !active.current ||
            ticket !== sequence ||
            getFirebaseAuth().currentUser?.uid !== user.uid
          )
            return;
          trustInboxPeer(user.uid, peerId, peer.peer.publicKey);
          keys.current = restored;
          restored = null;
          setOwnerId(user.uid);
          setUnlocked(true);
          setError("");
          readyCallback.current?.(true);
        } catch (failure) {
          if (active.current && ticket === sequence)
            setError(
              failure instanceof Error
                ? failure.message
                : "Could not connect messages.",
            );
        } finally {
          if (restored) clearInboxKeys(restored);
          if (active.current && ticket === sequence) setConnecting(false);
        }
      }
      void restore();
    });
    function forgotten() {
      reset();
      setConnecting(false);
    }
    window.addEventListener("chatter:device-forgotten", forgotten);
    return () => {
      active.current = false;
      uploadController.current?.abort();
      if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
      previewUrl.current = "";
      preparedMedia.current = null;
      sequence += 1;
      operation.current += 1;
      unsubscribe();
      window.removeEventListener("chatter:device-forgotten", forgotten);
      if (keys.current) clearInboxKeys(keys.current);
      keys.current = null;
      pending.current = null;
    };
  }, [peerId]);

  useEffect(() => {
    function clearHiddenMessage() {
      if (document.visibilityState !== "visible") {
        visibilityVersion.current += 1;
        setOpenedView(null);
      }
    }

    function clearLeavingMessage() {
      visibilityVersion.current += 1;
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

  async function send() {
    const ownKeys = keys.current;
    let value = selectedSticker ? packSticker(selectedSticker) : text.trim();

    if (
      busyRef.current ||
      !ownKeys ||
      (!selectedFile && !value) ||
      (!selectedFile && !validMessageContent(value)) ||
      !canSend
    ) {
      return;
    }

    busyRef.current = true;
    setBusy(true);
    setEmojiOpen(false);
    setError("");
    setNotice("");
    const version = ++operation.current;

    try {
      if (getFirebaseAuth().currentUser?.uid !== ownKeys.ownerId) {
        throw new Error("Your account changed. Please reopen messages.");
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

      let media: MediaAttachment | null = null;
      if (selectedFile) {
        const previous = preparedMedia.current;
        if (
          previous &&
          previous.file === selectedFile.file &&
          previous.viewOnce === viewOnce
        ) {
          media = previous.attachment;
        } else {
          const controller = new AbortController();
          uploadController.current = controller;
          media = await uploadInboxMedia(
            selectedFile.file,
            ownKeys.ownerId,
            peerId,
            viewOnce,
            controller.signal,
            (percent) => {
              if (active.current && operation.current === version)
                setUploadProgress(percent);
            },
          );
          if (
            !active.current ||
            operation.current !== version ||
            keys.current !== ownKeys
          )
            return;
          preparedMedia.current = {
            file: selectedFile.file,
            viewOnce,
            attachment: media,
          };
        }
        value = packMedia(media);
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
          messageId: media?.id ?? crypto.randomUUID(),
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
          mediaId: readMedia(message.text)?.id,
        }),
      });

      if (!active.current || operation.current !== version) return;

      pending.current = null;
      if (!selectedSticker && !selectedFile) setText("");
      removeFile();
      setSelectedSticker(null);
      setViewOnce(false);
      setNotice(
        message.context.viewOnce ? "View-once message sent." : "Message sent.",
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
      if (active.current) {
        setBusy(false);
        setUploadProgress(null);
      }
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
    setEmojiOpen(false);
    setError("");
    setNotice("");
    setOpenedView(null);

    const version = ++operation.current;
    let released = false;
    const visibleAtStart = visibilityVersion.current;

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
        mediaAccessToken?: string;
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

      if (
        document.visibilityState !== "visible" ||
        visibilityVersion.current !== visibleAtStart
      ) {
        setNotice(
          "The message was consumed while this tab was hidden and cannot be reopened.",
        );
        return;
      }

      setOpenedView({
        messageId: message.id,
        text: plaintext,
        accessToken: result.mediaAccessToken,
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
    <div className="chat-thread">
      {error && (
        <p role="alert" className="chat-feedback">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="chat-feedback">
          {notice}
        </p>
      )}
      {!unlocked && (
        <div className="chat-setup-note" role="status">
          {connecting ? (
            "Connecting messages…"
          ) : (
            <>
              Set up message access once on this browser.{" "}
              <Link href="/inbox/security">Continue setup</Link>
            </>
          )}
        </div>
      )}
      <div className="chat-history" aria-label="Message history" tabIndex={0}>
        <div className="chat-profile-intro">
          <Link href={`/authors/${encodeURIComponent(peerId)}`}>
            {peerName}
          </Link>
          <Link
            className="chat-pill"
            href={`/authors/${encodeURIComponent(peerId)}`}
          >
            View profile
          </Link>
        </div>
        {uniqueMessages.length === 0 && (
          <p className="chat-date">Start your conversation.</p>
        )}
        {uniqueMessages.map((message) => {
          const consumed = message.opened || consumedIds.includes(message.id);
          const createdAt = (
            message as InboxMessage & { createdAt?: string | null }
          ).createdAt;
          return (
            <article
              key={message.id}
              className={`chat-message ${message.mine ? "is-mine" : "is-theirs"}`}
              aria-label={message.mine ? "Your message" : "Received message"}
            >
              {message.viewOnce ? (
                <>
                  <span>
                    {consumed
                      ? "Opened"
                      : message.mine
                        ? "View-once message"
                        : "View-once message received"}
                  </span>
                  {!message.mine && !consumed && (
                    <button
                      className="chat-open-once"
                      disabled={busy || !unlocked || !canSend}
                      onClick={() => void openOnce(message)}
                    >
                      Open once
                    </button>
                  )}
                </>
              ) : (
                <MessageContent
                  value={
                    message.encrypted
                      ? unlocked
                        ? readable[message.id] || "Loading message…"
                        : "Restore message access to read this message."
                      : message.text || ""
                  }
                />
              )}
              {createdAt && Number.isFinite(new Date(createdAt).getTime()) && (
                <time
                  dateTime={createdAt}
                  title={new Date(createdAt).toLocaleString()}
                >
                  {new Date(createdAt).toLocaleTimeString([], {
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </time>
              )}
              {!message.mine && !message.encrypted && !message.viewOnce && (
                <button
                  className="chat-report"
                  onClick={() => onReport(message.id)}
                  disabled={busy}
                >
                  Report
                </button>
              )}
            </article>
          );
        })}
      </div>
      {openedView && (
        <section
          className="chat-once-view"
          aria-label="Opened view-once message"
        >
          <div>
            <strong>View-once message</strong>
            <button
              className="chat-icon-button"
              aria-label="Close message"
              onClick={() => setOpenedView(null)}
            >
              <X size={20} />
            </button>
          </div>
          <MessageContent
            value={openedView.text}
            accessToken={openedView.accessToken}
          />
          <small>
            Closing this message or hiding the tab removes it from view.
          </small>
        </section>
      )}
      {creatorOpen && ownerId && (
        <StickerCreator
          onClose={() => {
            setCreatorOpen(false);
            pickerButton.current?.focus();
          }}
          onUse={(sticker, save) => {
            if (getFirebaseAuth().currentUser?.uid !== ownerId)
              throw new Error("Your account changed. Reopen messages.");
            if (save) saveSticker(ownerId, sticker);
            removeFile();
            setSelectedSticker(sticker);
            setCreatorOpen(false);
            setEmojiOpen(false);
            pickerButton.current?.focus();
          }}
        />
      )}
      {selectedSticker && (
        <div className={styles.draft}>
          <Image
            src={selectedSticker.dataUrl}
            alt={selectedSticker.label}
            width={64}
            height={64}
            unoptimized
          />
          <span>
            {viewOnce ? "View-once sticker" : "Sticker ready to send"}
            {text.trim() ? " · Your text draft is kept separately" : ""}
          </span>
          <button
            type="button"
            className={styles.icon}
            aria-label="Remove selected sticker"
            disabled={busy}
            onClick={() => setSelectedSticker(null)}
          >
            <X size={20} />
          </button>
        </div>
      )}
      {selectedFile && (
        <div className={mediaStyles.draft}>
          {selectedFile.file.type.startsWith("image/") ? (
            <Image
              src={selectedFile.url}
              alt="Attachment preview"
              width={84}
              height={70}
              unoptimized
              className={mediaStyles.thumbnail}
            />
          ) : (
            <video
              src={selectedFile.url}
              className={mediaStyles.thumbnail}
              controls
              preload="metadata"
              playsInline
              aria-label="Video attachment preview"
            />
          )}
          <div className={mediaStyles.details}>
            <strong>{selectedFile.file.name}</strong>
            <small>
              {(selectedFile.file.size / 1048576).toFixed(1)} MB ·{" "}
              {viewOnce ? "View once" : "Ready to send"}
            </small>
            {text.trim() && <small>Your text draft is kept separately.</small>}
          </div>
          <button
            type="button"
            className="chat-icon-button"
            disabled={busy}
            aria-label="Remove attachment"
            onClick={removeFile}
          >
            <X size={20} />
          </button>
        </div>
      )}
      {uploadProgress !== null && (
        <div className={mediaStyles.progress} role="status">
          <span>
            {uploadProgress === 0
              ? "Preparing attachment…"
              : uploadProgress < 100
                ? `Uploading ${uploadProgress}%`
                : "Upload complete. Sending message…"}
          </span>
          <progress
            value={uploadProgress}
            max={100}
            aria-label="Attachment upload progress"
          />
          {uploadProgress < 100 && (
            <button
              className={mediaStyles.cancel}
              type="button"
              onClick={() => uploadController.current?.abort()}
            >
              Cancel upload
            </button>
          )}
        </div>
      )}
      <form
        className="chat-composer"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <input
          ref={attachmentInput}
          className="sr-only"
          type="file"
          tabIndex={-1}
          aria-label="Choose photo or video"
          accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
          onChange={(event) => {
            selectFile(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
        <button
          type="button"
          className="chat-composer-action"
          aria-label="Attach photo or video"
          title="Attach photo or video"
          disabled={busy || !unlocked || !canSend}
          onClick={() => attachmentInput.current?.click()}
        >
          <Paperclip size={22} />
        </button>
        {emojiOpen && ownerId && (
          <ExpressionPicker
            key={ownerId}
            ownerId={ownerId}
            onClose={() => {
              setEmojiOpen(false);
              pickerButton.current?.focus();
            }}
            onCreate={() => {
              setEmojiOpen(false);
              setCreatorOpen(true);
            }}
            onSticker={(sticker) => {
              removeFile();
              setSelectedSticker(sticker);
              setEmojiOpen(false);
            }}
            onEmoji={(emoji) => {
              if (selectedSticker || selectedFile) {
                setError(
                  "Remove the selected attachment to write a text message.",
                );
                return;
              }
              const input = inputRef.current;
              const start = input?.selectionStart ?? text.length;
              const end = input?.selectionEnd ?? text.length;
              const next = text.slice(0, start) + emoji + text.slice(end);
              if (next.length > 2000) {
                setError("Your message has reached 2,000 characters.");
                return;
              }
              setText(next);
              requestAnimationFrame(() => {
                input?.focus();
                input?.setSelectionRange(
                  start + emoji.length,
                  start + emoji.length,
                );
              });
            }}
          />
        )}
        <button
          type="button"
          className="chat-composer-action"
          ref={pickerButton}
          title="Emojis and stickers"
          aria-label="Choose emojis or stickers"
          aria-expanded={emojiOpen}
          disabled={busy || !unlocked || !canSend}
          onClick={() => setEmojiOpen((value) => !value)}
        >
          <Smile size={24} />
        </button>
        <button
          type="button"
          className={`chat-composer-action ${viewOnce ? "is-active" : ""}`}
          title="View once"
          aria-label="Send as view once"
          aria-pressed={viewOnce}
          disabled={busy || !unlocked || !canSend}
          onClick={() => setViewOnce((value) => !value)}
        >
          <Circle size={23} />
          <span className="chat-once-number">1</span>
        </button>
        <div className="chat-input-wrap">
          <label className="sr-only" htmlFor="chat-message-input">
            Message
          </label>
          <textarea
            ref={inputRef}
            id="chat-message-input"
            placeholder={
              selectedFile
                ? "Attachment ready to send"
                : selectedSticker
                  ? "Sticker ready to send"
                  : viewOnce
                    ? "View-once message…"
                    : "Message…"
            }
            value={text}
            maxLength={2000}
            rows={1}
            disabled={
              busy ||
              !unlocked ||
              !canSend ||
              !!selectedSticker ||
              !!selectedFile
            }
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                void send();
              }
            }}
          />
          <button
            type="submit"
            className="chat-send"
            aria-label="Send message"
            disabled={
              busy ||
              !unlocked ||
              !canSend ||
              (!selectedSticker && !selectedFile && !text.trim())
            }
          >
            <Send size={21} />
          </button>
        </div>
      </form>
    </div>
  );
}
