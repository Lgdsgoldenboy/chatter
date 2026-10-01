"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { authenticatedRequest, inboxAction } from "@/lib/inbox-client";
import type { InboxData } from "@/lib/inbox-client";

export default function InboxPanel({ peerId }: { peerId?: string }) {
  const [data, setData] = useState<InboxData | null>(null);
  const [tab, setTab] = useState<"messages" | "notifications">("messages");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const busyRef = useRef(false);
  const pendingMessage = useRef<{ id: string; text: string } | null>(null);

  const fetchInbox = useCallback(() => {
    const suffix = peerId ? `?with=${encodeURIComponent(peerId)}` : "";

    return authenticatedRequest<InboxData>(`/api/inbox${suffix}`);
  }, [peerId]);

  useEffect(() => {
    let active = true;

    void fetchInbox()
      .then((result) => {
        if (active) setData(result);
      })
      .catch((failure: unknown) => {
        if (active) {
          setError(
            failure instanceof Error ? failure.message : "Couldn’t load inbox.",
          );
        }
      });

    return () => {
      active = false;
    };
  }, [fetchInbox]);

  async function refresh() {
    if (busyRef.current) return;

    busyRef.current = true;
    setBusy(true);
    setError("");

    try {
      setData(await fetchInbox());
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Refresh failed.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function act(body: Record<string, unknown>, onSaved?: () => void) {
    if (busyRef.current) return;

    busyRef.current = true;
    setBusy(true);
    setError("");

    try {
      await inboxAction(body);
      onSaved?.();

      try {
        setData(await fetchInbox());
      } catch {
        setError("Your change was saved. Refresh to update the inbox.");
      }
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Couldn’t save this change.",
      );
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  const unreadMessages =
    data?.conversations.filter((item) => item.unread).length ?? 0;
  const unreadNotifications =
    data?.notifications.filter((item) => !item.read).length ?? 0;

  return (
    <section className="mx-auto max-w-5xl px-5 py-8 sm:px-8">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-4xl">Your inbox</h1>
        <button
          type="button"
          disabled={busy}
          onClick={() => void refresh()}
          className="button-secondary"
        >
          {busy ? "Please wait…" : "Refresh"}
        </button>
      </div>

      <div className="mt-6 flex flex-wrap gap-3">
        <button
          type="button"
          aria-pressed={tab === "messages"}
          onClick={() => setTab("messages")}
          className="button-secondary"
        >
          Messages · {unreadMessages} unread conversations
        </button>
        <button
          type="button"
          aria-pressed={tab === "notifications"}
          onClick={() => setTab("notifications")}
          className="button-secondary"
        >
          Notifications · {unreadNotifications} unread
        </button>
      </div>

      <p className="mt-3 text-xs text-muted">
        Showing the latest 50 items per list. Select Refresh for updates. Unread
        counts apply to the loaded items.
      </p>

      {error && (
        <p role="alert" className="mt-5 text-danger">
          {error}
        </p>
      )}

      {!data && !error && (
        <p role="status" className="mt-6 text-muted">
          Loading inbox…
        </p>
      )}

      {data && tab === "notifications" && (
        <div className="mt-6 space-y-4">
          {data.notifications.length === 0 && (
            <p className="text-muted">No notifications yet.</p>
          )}

          {data.notifications.map((item) => (
            <article
              key={item.id}
              className="rounded-lg border border-border p-5"
            >
              <p className={item.read ? "text-muted" : "font-semibold"}>
                {item.text}
              </p>
              <p className="mt-2 text-xs text-muted">
                {item.read ? "Read" : "Unread"}
              </p>
              <div className="mt-3 flex flex-wrap gap-4">
                <Link
                  href={`/stories/${encodeURIComponent(item.storyId)}`}
                  className="text-primary underline"
                >
                  Open story
                </Link>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void act({
                      action: "notification-read",
                      id: item.id,
                      read: !item.read,
                    })
                  }
                  className="text-primary underline"
                >
                  Mark as {item.read ? "unread" : "read"}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {data && tab === "messages" && (
        <div className="mt-6 grid gap-6 lg:grid-cols-[260px_1fr]">
          <nav aria-label="Conversations" className="space-y-3">
            {data.conversations.length === 0 && (
              <p className="text-muted">
                No conversations yet. Visit an author’s profile to message them.
              </p>
            )}

            {data.conversations.map((item) => (
              <Link
                key={item.peerId}
                href={`/inbox?with=${encodeURIComponent(item.peerId)}`}
                aria-current={peerId === item.peerId ? "page" : undefined}
                className="block rounded-lg border border-border p-4 hover:bg-surface-muted"
              >
                <span className="font-semibold">{item.name}</span>
                {item.unread && (
                  <span className="ml-2 text-xs text-primary">Unread</span>
                )}
                <p className="mt-2 truncate text-sm text-muted">
                  {item.preview}
                </p>
              </Link>
            ))}
          </nav>

          <section className="min-w-0 rounded-lg border border-border p-5">
            {!peerId ? (
              <p className="text-muted">Choose a conversation.</p>
            ) : (
              <>
                <Link
                  href={`/authors/${encodeURIComponent(peerId)}`}
                  className="text-xl font-semibold text-primary hover:underline"
                >
                  {data.peerName}
                </Link>

                <div className="my-6 max-h-[420px] space-y-3 overflow-y-auto">
                  {data.messages.length === 0 && (
                    <p className="text-muted">Start the conversation.</p>
                  )}

                  {data.messages.map((item) => (
                    <article
                      key={item.id}
                      className={`max-w-[90%] rounded-lg p-3 ${
                        item.mine
                          ? "ml-auto bg-primary text-primary-foreground"
                          : "bg-surface-muted"
                      }`}
                    >
                      <p className="mb-1 text-xs">
                        {item.mine ? "You" : data.peerName}
                      </p>
                      <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                        {item.text}
                      </p>
                    </article>
                  ))}
                </div>

                {data.lastMessageId && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void act({
                        action: "conversation-read",
                        peerId,
                        lastMessageId: data.lastMessageId,
                      })
                    }
                    className="mb-5 text-sm text-primary underline"
                  >
                    Mark conversation as read
                  </button>
                )}

                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    const value = text.trim();
                    if (!value || busyRef.current) return;

                    if (pendingMessage.current?.text !== value) {
                      pendingMessage.current = {
                        id: crypto.randomUUID(),
                        text: value,
                      };
                    }

                    void act(
                      {
                        action: "send",
                        peerId,
                        text: value,
                        requestId: pendingMessage.current.id,
                      },
                      () => {
                        setText("");
                        pendingMessage.current = null;
                      },
                    );
                  }}
                >
                  <label htmlFor="inbox-message" className="form-label">
                    Your message
                  </label>
                  <textarea
                    id="inbox-message"
                    value={text}
                    onChange={(event) => setText(event.target.value)}
                    disabled={busy}
                    required
                    maxLength={2000}
                    rows={4}
                    className="form-input"
                  />
                  <button
                    type="submit"
                    disabled={busy || !text.trim()}
                    className="button-primary mt-3"
                  >
                    Send message
                  </button>
                </form>
              </>
            )}
          </section>
        </div>
      )}
    </section>
  );
}
