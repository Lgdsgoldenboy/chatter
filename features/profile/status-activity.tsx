"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { ReactNode } from "react";
import { getFirebaseAuth } from "@/lib/firebase";
import type {
  StatusActivity as Activity,
  StatusComment,
  StatusViewer,
} from "@/lib/status-activity";
import { MAX_REPLY_DEPTH } from "@/lib/status-activity";

type Props = {
  authorId: string;
  statusId: string;
  viewerId: string;
  expiresAt: string;
  isOwner: boolean;
};

export default function StatusActivity({
  authorId,
  statusId,
  viewerId,
  expiresAt,
  isOwner,
}: Props) {
  const endpoint = `/api/status/${encodeURIComponent(authorId)}/${encodeURIComponent(statusId)}/activity`;
  const host = useRef<HTMLDivElement>(null);
  const alive = useRef(false);
  const sending = useRef(false);
  const pending = useRef<{
    requestId: string;
    text: string;
    parentId: string | null;
  } | null>(null);
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<Activity | null>(null);
  const [viewers, setViewers] = useState<StatusViewer[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [text, setText] = useState("");
  const [reply, setReply] = useState<StatusComment | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [expired, setExpired] = useState(false);
  const [loading, setLoading] = useState(false);
  const sequence = useRef(0);
  const input = useRef<HTMLTextAreaElement>(null);

  const request = useCallback(
    async <T,>(suffix = "", body?: unknown): Promise<T> => {
      const auth = getFirebaseAuth();
      const user = auth.currentUser;
      if (!user || user.uid !== viewerId)
        throw new Error("Your account changed. Refresh the page.");
      if (Date.now() >= Date.parse(expiresAt))
        throw new Error("This status has expired.");
      const response = await fetch(endpoint + suffix, {
        method: body ? "POST" : "GET",
        cache: "no-store",
        headers: {
          Authorization: `Bearer ${await user.getIdToken()}`,
          "Content-Type": "application/json",
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result)
        throw new Error(
          result?.error || "Couldn’t load this discussion. Try again.",
        );
      if (
        auth.currentUser?.uid !== viewerId ||
        Date.now() >= Date.parse(expiresAt)
      )
        throw new Error("This status is no longer available.");
      return result as T;
    },
    [endpoint, viewerId, expiresAt],
  );

  const load = useCallback(async () => {
    const ticket = ++sequence.current;
    try {
      const result = await request<Activity>();
      if (!alive.current || ticket !== sequence.current) return;
      setData(result);
      setViewers(result.viewers);
      setCursor(result.nextCursor);
      setError("");
    } catch (failure) {
      if (alive.current && ticket === sequence.current) {
        setData(null);
        setViewers([]);
        setCursor(null);
        setError(
          failure instanceof Error
            ? failure.message
            : "Couldn’t load discussion.",
        );
      }
    } finally {
      if (alive.current && ticket === sequence.current) setLoading(false);
    }
  }, [request]);

  useEffect(() => {
    const requestSequence = sequence;
    alive.current = true;

    const timeout = window.setTimeout(
      () => {
        requestSequence.current++;
        setExpired(true);
        setData(null);
        setViewers([]);
        setText("");
        setReply(null);
      },
      Math.max(0, Date.parse(expiresAt) - Date.now()),
    );

    return () => {
      alive.current = false;
      requestSequence.current++;
      window.clearTimeout(timeout);
    };
  }, [expiresAt]);

  // Count only statuses visible for one second in a foreground tab, not feed previews.
  useEffect(() => {
    if (isOwner) return;
    const target = host.current?.closest("article");
    if (!target) return;
    let stopped = false,
      recorded = false,
      inFlight = false,
      visible = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function schedule() {
      clearTimeout(timer);
      if (
        !visible ||
        document.visibilityState !== "visible" ||
        recorded ||
        inFlight ||
        stopped
      )
        return;
      timer = setTimeout(() => {
        inFlight = true;
        void request("", { action: "view" })
          .then(() => {
            recorded = true;
            if (!stopped)
              window.dispatchEvent(
                new CustomEvent("chatter-status-viewed", {
                  detail: { viewerId, authorId, statusId },
                }),
              );
          })
          .catch(() => {
            // The next visibility change can retry; the server deduplicates by viewer ID.
          })
          .finally(() => {
            inFlight = false;
          });
      }, 1000);
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      schedule();
    });
    observer.observe(target);
    document.addEventListener("visibilitychange", schedule);
    return () => {
      stopped = true;
      clearTimeout(timer);
      observer.disconnect();
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [request, isOwner, viewerId, authorId, statusId]);

  useEffect(() => {
    if (!open || expired) return;

    const requestSequence = sequence;

    const refresh = () => {
      if (document.visibilityState === "visible") {
        void load();
      }
    };

    const initialLoad = window.setTimeout(refresh, 0);

    const interval = viewerOpen
      ? undefined
      : window.setInterval(refresh, 15_000);

    window.addEventListener("focus", refresh);

    return () => {
      requestSequence.current++;
      window.clearTimeout(initialLoad);

      if (interval !== undefined) {
        window.clearInterval(interval);
      }

      window.removeEventListener("focus", refresh);
    };
  }, [open, expired, load, viewerOpen]);

  async function send() {
    if (sending.current || !text.trim() || expired) return;
    sending.current = true;
    setBusy(true);
    setError("");
    const draft = { text: text.trim(), parentId: reply?.id ?? null };
    if (
      !pending.current ||
      pending.current.text !== draft.text ||
      pending.current.parentId !== draft.parentId
    )
      pending.current = { ...draft, requestId: crypto.randomUUID() };
    try {
      await request("", { action: "comment", ...pending.current });
      if (!alive.current) return;
      pending.current = null;
      setText("");
      setReply(null);
      await load();
    } catch (failure) {
      if (alive.current)
        setError(
          failure instanceof Error ? failure.message : "Couldn’t send comment.",
        );
    } finally {
      sending.current = false;
      if (alive.current) setBusy(false);
    }
  }

  async function moreViewers() {
    if (!cursor || busy) return;
    setBusy(true);
    const ticket = sequence.current;
    try {
      const result = await request<Activity>(
        `?cursor=${encodeURIComponent(cursor)}`,
      );
      if (alive.current && ticket === sequence.current) {
        setViewers((current) =>
          Array.from(
            new Map(
              [...current, ...result.viewers].map((v) => [v.id, v]),
            ).values(),
          ),
        );
        setCursor(result.nextCursor);
      }
    } catch (failure) {
      if (alive.current)
        setError(
          failure instanceof Error ? failure.message : "Couldn’t load viewers.",
        );
    } finally {
      if (alive.current) setBusy(false);
    }
  }

  function thread(parentId: string | null, level = 0): ReactNode {
    if (level > MAX_REPLY_DEPTH) return null;
    return data?.comments
      .filter((c) => c.parentId === parentId)
      .map((comment) => (
        <li key={comment.id} className="mt-4 min-w-0">
          <div className="rounded-lg bg-surface-muted p-3">
            <Link
              href={`/authors/${encodeURIComponent(comment.userId)}`}
              className="text-sm font-semibold text-primary"
            >
              {comment.name}
            </Link>
            <p className="mt-1 whitespace-pre-wrap break-words text-sm">
              {comment.text}
            </p>
            <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted">
              <time dateTime={comment.createdAt}>
                {new Date(comment.createdAt).toLocaleString()}
              </time>
              {comment.depth < MAX_REPLY_DEPTH && (
                <button
                  type="button"
                  disabled={busy}
                  className="text-primary underline"
                  onClick={() => {
                    setReply(comment);
                    input.current?.focus();
                  }}
                >
                  Reply
                </button>
              )}
            </div>
          </div>
          <ul className="ml-2 border-l border-border pl-2 sm:ml-4 sm:pl-3">
            {thread(comment.id, level + 1)}
          </ul>
        </li>
      ));
  }

  return (
    <div ref={host} className="mt-4 border-t border-border pt-4">
      {expired ? (
        <p role="status" className="text-sm text-muted">
          This status and its conversation have expired.
        </p>
      ) : (
        <>
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
            className="text-sm font-medium text-primary underline"
          >
            {open
              ? "Close conversation"
              : isOwner
                ? "Views and conversation"
                : "Join conversation"}
          </button>
          {!isOwner && (
            <p className="mt-2 text-xs text-muted">
              The author can see that you viewed this status.
            </p>
          )}
          {open && (
            <div className="mt-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-semibold">
                  Conversation{data ? ` (${data.comments.length})` : ""}
                </h3>
                <button
                  type="button"
                  disabled={loading || busy}
                  onClick={() => {
                    setLoading(true);
                    void load();
                  }}
                  className="text-sm underline disabled:opacity-50"
                >
                  Refresh
                </button>
              </div>
              <p className="mt-2 text-xs text-muted">
                Replies are visible to this status’s audience and disappear with
                the status.
              </p>
              {!error && !data && (
                <p role="status" className="mt-3 text-sm">
                  Loading…
                </p>
              )}
              {error && (
                <p role="alert" className="mt-3 text-sm text-danger">
                  {error}
                </p>
              )}
              {data && (
                <>
                  {isOwner && (
                    <div className="mt-4">
                      <button
                        type="button"
                        aria-expanded={viewerOpen}
                        onClick={() => setViewerOpen((value) => !value)}
                        className="text-sm text-primary underline"
                      >
                        {data.viewCount ?? 0} unique viewers
                      </button>
                      {viewerOpen && (
                        <div className="mt-2 rounded-lg border border-border p-3">
                          {viewers.length === 0 ? (
                            <p className="text-sm text-muted">
                              No views yet. Your own views aren’t counted.
                            </p>
                          ) : (
                            <ul className="space-y-2">
                              {viewers.map((viewer) => (
                                <li
                                  key={viewer.id}
                                  className="flex flex-wrap justify-between gap-2 text-sm"
                                >
                                  <Link
                                    href={`/authors/${encodeURIComponent(viewer.id)}`}
                                  >
                                    {viewer.name}
                                  </Link>
                                  <time
                                    className="text-xs text-muted"
                                    dateTime={viewer.viewedAt}
                                  >
                                    {new Date(viewer.viewedAt).toLocaleString()}
                                  </time>
                                </li>
                              ))}
                            </ul>
                          )}
                          {cursor && (
                            <button
                              type="button"
                              disabled={busy}
                              className="mt-3 text-sm underline"
                              onClick={() => void moreViewers()}
                            >
                              Load more viewers
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                  {data.comments.length === 0 ? (
                    <p className="mt-4 text-sm text-muted">
                      Start the conversation.
                    </p>
                  ) : (
                    <ul>{thread(null)}</ul>
                  )}
                  <form
                    className="mt-5 space-y-3"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void send();
                    }}
                  >
                    {reply && (
                      <div className="flex justify-between gap-3 text-sm">
                        <span>Replying to {reply.name}</span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setReply(null)}
                          className="underline"
                        >
                          Cancel reply
                        </button>
                      </div>
                    )}
                    <label className="block">
                      <span className="form-label">
                        {reply ? "Your reply" : "Your comment"}
                      </span>
                      <textarea
                        ref={input}
                        value={text}
                        onChange={(event) => setText(event.target.value)}
                        maxLength={1000}
                        rows={3}
                        disabled={busy}
                        className="form-input mt-2 w-full"
                      />
                    </label>
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-muted">
                        {text.length}/1,000
                      </span>
                      <button
                        type="submit"
                        disabled={busy || !text.trim()}
                        className="button-primary disabled:opacity-50"
                      >
                        {busy
                          ? "Sending…"
                          : reply
                            ? "Post reply"
                            : "Post comment"}
                      </button>
                    </div>
                  </form>
                </>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
