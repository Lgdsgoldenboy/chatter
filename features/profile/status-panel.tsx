"use client";

import Image from "next/image";
import StatusActivity from "./status-activity";
import { useEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { onAuthStateChanged } from "firebase/auth";
import type { User } from "firebase/auth";
import { getFirebaseAuth } from "@/lib/firebase";
import StatusVideo from "@/features/profile/status-video";
import { uploadStatusMedia, type StatusMedia } from "@/lib/status-upload";

type StatusItem = {
  id: string;
  authorId: string;
  text: string;
  audience: "followers" | "friends";
  createdAt: string;
  expiresAt: string;
  isOwner: boolean;
  seen: boolean;
  media?: {
    kind: "image" | "video";
    url: string;
    urlExpiresAt: string;
  } | null;
};

type Session =
  | { status: "loading" }
  | { status: "ready"; user: User | null }
  | { status: "error" };

export default function StatusPanel({
  authorId,
  showComposer = true,
  presentation = "cards",
}: {
  authorId?: string;
  showComposer?: boolean;
  presentation?: "cards" | "viewer" | "compose";
}) {
  const [session, setSession] = useState<Session>({
    status: "loading",
  });

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    async function subscribe() {
      try {
        const auth = getFirebaseAuth();

        if (!active) return;

        unsubscribe = onAuthStateChanged(
          auth,
          (user) => {
            if (active) setSession({ status: "ready", user });
          },
          () => {
            if (active) setSession({ status: "error" });
          },
        );
      } catch {
        if (active) setSession({ status: "error" });
      }
    }

    void subscribe();

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  if (session.status === "loading") {
    return (
      <p role="status" className="mt-8 text-sm text-muted">
        Loading statuses…
      </p>
    );
  }

  if (session.status === "error") {
    return (
      <p role="alert" className="mt-8 text-sm text-danger">
        Couldn’t load your session. Refresh to try again.
      </p>
    );
  }

  if (!session.user) {
    return (
      <p className="mt-8 text-sm text-muted">
        Sign in to view statuses from people you follow.
      </p>
    );
  }

  const targetId = authorId || session.user.uid;

  return (
    <StatusContent
      key={`${session.user.uid}:${targetId}`}
      user={session.user}
      authorId={targetId}
      showComposer={showComposer}
      presentation={presentation}
    />
  );
}

function StatusContent({
  user,
  authorId,
  showComposer,
  presentation,
}: {
  user: User;
  authorId: string;
  showComposer: boolean;
  presentation: "cards" | "viewer" | "compose";
}) {
  const isOwner = user.uid === authorId;
  const endpoint = `/api/status/${encodeURIComponent(authorId)}`;

  const [items, setItems] = useState<StatusItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [audience, setAudience] = useState<"followers" | "friends">(
    "followers",
  );
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [revision, setRevision] = useState(0);
  const [attachment, setAttachment] = useState<{
    file: File;
    previewUrl: string;
  } | null>(null);

  const mounted = useRef(false);
  const mutationLock = useRef(false);
  const requestVersion = useRef(0);
  const previewUrlRef = useRef<string | null>(null);
  const uploadedAttachment = useRef<{
    file: File;
    media: StatusMedia;
  } | null>(null);
  const pendingPublish = useRef<{
    text: string;
    audience: "followers" | "friends";
    requestId: string;
    media: StatusMedia | null;
  } | null>(null);

  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
      requestVersion.current += 1;

      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);

  function clearAttachment() {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }

    uploadedAttachment.current = null;
    setAttachment(null);
  }

  function chooseAttachment(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file || mutationLock.current) return;

    const imageTypes = ["image/jpeg", "image/png", "image/webp"];
    const videoTypes = ["video/mp4", "video/webm"];

    const isImage = imageTypes.includes(file.type);
    const isVideo = videoTypes.includes(file.type);

    if (!isImage && !isVideo) {
      setError("Choose a JPG, PNG, WebP, MP4, or WebM file.");
      return;
    }

    const maximumBytes = (isImage ? 5 : 25) * 1024 * 1024;

    if (file.size === 0 || file.size > maximumBytes) {
      setError(
        isImage ? "Choose an image up to 5 MB." : "Choose a video up to 25 MB.",
      );
      return;
    }

    clearAttachment();

    const previewUrl = URL.createObjectURL(file);
    previewUrlRef.current = previewUrl;

    setAttachment({ file, previewUrl });
    setError("");
    setFeedback("");
  }

  async function sendRequest<T>(
    url: string,
    options: RequestInit = {},
  ): Promise<T> {
    const auth = getFirebaseAuth();

    if (auth.currentUser?.uid !== user.uid) {
      throw new Error("Your session changed. Refresh this page.");
    }

    const token = await user.getIdToken();
    const headers = new Headers(options.headers);
    headers.set("Authorization", `Bearer ${token}`);

    const response = await fetch(url, {
      ...options,
      headers,
      cache: "no-store",
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || "Couldn’t complete this request.");
    }

    if (auth.currentUser?.uid !== user.uid) {
      throw new Error("Your session changed. Refresh this page.");
    }

    return result as T;
  }

  useEffect(() => {
    let active = true;

    async function load() {
      if (mutationLock.current) return;

      const version = ++requestVersion.current;

      try {
        const token = await user.getIdToken();
        const response = await fetch(endpoint, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });

        if (!response.ok) {
          throw new Error("Couldn’t load statuses. Please refresh.");
        }

        const data = (await response.json()) as {
          items: StatusItem[];
        };

        if (
          active &&
          version === requestVersion.current &&
          getFirebaseAuth().currentUser?.uid === user.uid
        ) {
          const available = data.items.filter(
            (item) => Date.parse(item.expiresAt) > Date.now(),
          );
          if (presentation === "viewer")
            available.sort(
              (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt),
            );
          setItems(available);
          setSelectedId((current) =>
            available.some((item) => item.id === current)
              ? current
              : (available.find((item) => !item.seen)?.id ??
                available[0]?.id ??
                null),
          );
        }
      } catch (loadError) {
        if (active && version === requestVersion.current) {
          // Hide previously loaded content if access cannot be checked.
          setItems([]);
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Couldn’t load statuses.",
          );
        }
      } finally {
        if (active && version === requestVersion.current) {
          setLoading(false);
        }
      }
    }

    void load();

    const interval = window.setInterval(() => void load(), 60_000);
    const handleFocus = () => void load();
    window.addEventListener("focus", handleFocus);

    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("focus", handleFocus);
    };
  }, [endpoint, user, revision, presentation]);

  // Remove content at expiry without waiting for another API request.
  useEffect(() => {
    if (!items.length) return;

    const nextExpiry = Math.min(
      ...items.map((item) => Date.parse(item.expiresAt)),
    );

    const timeout = window.setTimeout(
      () => {
        setItems((current) =>
          current.filter((item) => Date.parse(item.expiresAt) > Date.now()),
        );
      },
      Math.max(0, nextExpiry - Date.now()) + 50,
    );

    return () => window.clearTimeout(timeout);
  }, [items]);

  async function publish() {
    const trimmed = text.trim();
    const file = attachment?.file ?? null;

    if (mutationLock.current || trimmed.length > 700 || (!trimmed && !file)) {
      return;
    }

    mutationLock.current = true;
    requestVersion.current += 1;
    setBusy(true);
    setError("");
    setFeedback("");

    try {
      let media: StatusMedia | null = null;

      if (file) {
        if (uploadedAttachment.current?.file === file) {
          media = uploadedAttachment.current.media;
        } else {
          setFeedback("Uploading your attachment…");
          media = await uploadStatusMedia(file);

          if (!mounted.current) return;

          uploadedAttachment.current = { file, media };
        }
      }

      if (!mounted.current) return;

      const previous = pendingPublish.current;

      if (
        !previous ||
        previous.text !== trimmed ||
        previous.audience !== audience ||
        previous.media?.publicId !== media?.publicId ||
        previous.media?.kind !== media?.kind
      ) {
        pendingPublish.current = {
          text: trimmed,
          audience,
          media,
          requestId: crypto.randomUUID(),
        };
      }

      setFeedback("Publishing your status…");

      await sendRequest(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pendingPublish.current),
      });

      if (!mounted.current) return;

      pendingPublish.current = null;
      setText("");
      clearAttachment();
      setFeedback("Status published. It expires in 24 hours.");
      window.dispatchEvent(new CustomEvent("chatter-status-changed"));
    } catch (publishError) {
      if (mounted.current) {
        setFeedback("");
        setError(
          publishError instanceof Error
            ? publishError.message
            : "Couldn’t publish your status.",
        );
      }
    } finally {
      mutationLock.current = false;

      if (mounted.current) {
        setBusy(false);
        setRevision((current) => current + 1);
      }
    }
  }

  async function removeStatus(id: string) {
    if (mutationLock.current) return;
    if (!window.confirm("Delete this status?")) return;

    mutationLock.current = true;
    requestVersion.current += 1;
    setBusy(true);
    setError("");
    setFeedback("");

    try {
      await sendRequest(`${endpoint}?statusId=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });

      if (!mounted.current) return;

      setItems((current) => current.filter((item) => item.id !== id));
      setFeedback("Status deleted.");
      window.dispatchEvent(new CustomEvent("chatter-status-changed"));
    } catch (deleteError) {
      if (mounted.current) {
        setError(
          deleteError instanceof Error
            ? deleteError.message
            : "Couldn’t delete this status.",
        );
      }
    } finally {
      mutationLock.current = false;

      if (mounted.current) {
        setBusy(false);
        setRevision((current) => current + 1);
      }
    }
  }

  const selectedIndex = Math.max(
    0,
    items.findIndex((item) => item.id === selectedId),
  );
  const visibleItems =
    presentation === "viewer"
      ? items.slice(selectedIndex, selectedIndex + 1)
      : items;

  return (
    <section
      className={
        presentation === "cards"
          ? "mt-10 border-t border-border pt-8"
          : "min-w-0"
      }
    >
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-xl">
          {presentation === "compose"
            ? "Create a status"
            : isOwner
              ? "Your status"
              : "Status"}
        </h2>

        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setError("");
            setRevision((current) => current + 1);
          }}
          className="text-sm underline disabled:opacity-50"
        >
          Refresh
        </button>
      </div>

      {showComposer && isOwner && (
        <form
          className="mt-5 space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void publish();
          }}
        >
          <label className="block">
            <span className="form-label">Share a moment</span>
            <textarea
              value={text}
              onChange={(event) => setText(event.target.value)}
              maxLength={700}
              rows={4}
              disabled={busy}
              placeholder="What’s on your mind?"
              className="form-input mt-2 w-full resize-y"
            />
          </label>

          <p className="text-right text-xs text-muted">{text.length}/700</p>

          <label className="block">
            <span className="form-label">Photo or video</span>

            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
              onChange={chooseAttachment}
              disabled={busy}
              className="mt-2 block w-full text-sm text-muted
      file:mr-4 file:rounded-md file:border-0
      file:bg-surface-muted file:px-4 file:py-2
      file:text-primary disabled:opacity-50"
            />
          </label>

          <p className="text-xs text-muted">
            Images up to 5 MB. Videos up to 25 MB. One attachment per status.
          </p>

          {attachment && (
            <div className="rounded-lg border border-border p-3">
              {attachment.file.type.startsWith("image/") ? (
                <div className="relative aspect-video overflow-hidden rounded-md">
                  <Image
                    src={attachment.previewUrl}
                    alt="Selected status attachment"
                    fill
                    unoptimized
                    sizes="(max-width: 768px) 100vw, 700px"
                    className="object-contain"
                  />
                </div>
              ) : (
                <video
                  src={attachment.previewUrl}
                  controls
                  playsInline
                  preload="metadata"
                  aria-label="Selected status video"
                  className="max-h-96 w-full rounded-md"
                />
              )}

              <div className="mt-3 flex items-center justify-between gap-3">
                <p className="min-w-0 truncate text-sm text-muted">
                  {attachment.file.name}
                </p>

                <button
                  type="button"
                  disabled={busy}
                  onClick={clearAttachment}
                  className="shrink-0 text-sm text-danger underline disabled:opacity-50"
                >
                  Remove attachment
                </button>
              </div>
            </div>
          )}

          <label className="block">
            <span className="form-label">Who can see this?</span>
            <select
              value={audience}
              onChange={(event) =>
                setAudience(
                  event.target.value === "friends" ? "friends" : "followers",
                )
              }
              disabled={busy}
              className="form-input mt-2 w-full"
            >
              <option value="followers">Followers</option>
              <option value="friends">Friends only</option>
            </select>
          </label>

          <p className="text-sm text-muted">
            Friends are people you follow who also follow you. Statuses
            disappear after 24 hours.
          </p>

          <button
            type="submit"
            disabled={busy || (!text.trim() && !attachment)}
            className="button-primary disabled:opacity-50"
          >
            {busy ? "Please wait…" : "Publish status"}
          </button>
        </form>
      )}

      {error && (
        <p role="alert" className="mt-4 text-sm text-danger">
          {error}
        </p>
      )}

      {feedback && (
        <p role="status" className="mt-4 text-sm text-primary">
          {feedback}
        </p>
      )}

      {presentation !== "compose" &&
        (loading ? (
          <p role="status" className="mt-6 text-muted">
            Loading statuses…
          </p>
        ) : items.length === 0 ? (
          <p className="mt-6 text-sm text-muted">
            {isOwner
              ? "You have no active statuses."
              : "No statuses are available to you right now."}
          </p>
        ) : (
          <div className="mt-6 space-y-4">
            {presentation === "viewer" && items.length > 0 && (
              <div className="space-y-3">
                <div
                  className="flex gap-1"
                  aria-label={`Status ${selectedIndex + 1} of ${items.length}`}
                >
                  {items.map((moment, index) => (
                    <button
                      key={moment.id}
                      type="button"
                      aria-label={`Open status ${index + 1}`}
                      aria-current={
                        index === selectedIndex ? "step" : undefined
                      }
                      onClick={() => setSelectedId(moment.id)}
                      className="min-h-6 min-w-0 flex-1 py-2"
                    >
                      <span
                        className={`block h-1 rounded-full ${index <= selectedIndex ? "bg-primary" : "bg-border"}`}
                      />
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-between gap-3 text-sm">
                  <button
                    type="button"
                    disabled={selectedIndex === 0}
                    onClick={() => setSelectedId(items[selectedIndex - 1].id)}
                    className="rounded-full border border-border px-4 py-2 disabled:opacity-30"
                  >
                    Previous
                  </button>
                  <span className="text-muted">
                    {selectedIndex + 1} / {items.length}
                  </span>
                  <button
                    type="button"
                    disabled={selectedIndex === items.length - 1}
                    onClick={() => setSelectedId(items[selectedIndex + 1].id)}
                    className="rounded-full border border-border px-4 py-2 disabled:opacity-30"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
            {visibleItems.map((item) => (
              <article
                key={item.id}
                className={
                  presentation === "viewer"
                    ? "rounded-2xl border border-border bg-surface p-4 sm:p-6"
                    : "rounded-xl border border-border bg-surface p-5"
                }
              >
                {item.media && (
                  <div className="mb-4">
                    {item.media.kind === "image" ? (
                      <div
                        className={
                          presentation === "viewer"
                            ? "relative h-[min(52dvh,520px)] overflow-hidden rounded-lg"
                            : "relative aspect-video overflow-hidden rounded-lg"
                        }
                      >
                        <Image
                          src={item.media.url}
                          alt={item.text || "Status photo"}
                          fill
                          unoptimized
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          sizes="(max-width: 768px) 100vw, 700px"
                          className="object-contain"
                        />
                      </div>
                    ) : (
                      <StatusVideo
                        key={item.id}
                        url={item.media.url}
                        label={item.text || "Status video"}
                        onRefresh={() => {
                          setError("");
                          setRevision((current) => current + 1);
                        }}
                      />
                    )}
                  </div>
                )}

                <p className="whitespace-pre-wrap break-words text-lg leading-relaxed">
                  {item.text}
                </p>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-xs text-muted">
                  <span>
                    {item.audience === "friends" ? "Friends only" : "Followers"}
                    {" · Expires "}
                    <time dateTime={item.expiresAt}>
                      {new Date(item.expiresAt).toLocaleString()}
                    </time>
                  </span>

                  {isOwner && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void removeStatus(item.id)}
                      className="text-danger underline disabled:opacity-50"
                    >
                      Delete status
                    </button>
                  )}
                </div>
                <StatusActivity
                  authorId={authorId}
                  statusId={item.id}
                  viewerId={user.uid}
                  expiresAt={item.expiresAt}
                  isOwner={isOwner}
                />
              </article>
            ))}
          </div>
        ))}
    </section>
  );
}
