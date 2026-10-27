"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import EncryptedThread from "@/features/inbox/encrypted-thread";
import RecipientKeyVerification from "@/features/inbox/recipient-key-verification";
import { authenticatedRequest, inboxAction } from "@/lib/inbox-client";
import type { InboxData } from "@/lib/inbox-client";

export default function InboxPanel({ peerId }: { peerId?: string }) {
  return <InboxPanelContent key={peerId ?? "list"} peerId={peerId} />;
}

function InboxPanelContent({ peerId }: { peerId?: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const tab =
    searchParams.get("tab") === "notifications" ? "notifications" : "messages";

  function changeTab(nextTab: "messages" | "notifications") {
    const params = new URLSearchParams(searchParams.toString());

    if (nextTab === "notifications") {
      params.set("tab", "notifications");
    } else {
      params.delete("tab");
    }

    const query = params.toString();
    router.replace(query ? `/inbox?${query}` : "/inbox", {
      scroll: false,
    });
  }

  const [data, setData] = useState<InboxData | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reportId, setReportId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState("spam");

  const busyRef = useRef(false);
  const acknowledged = useRef(new Set<string>());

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

  useEffect(() => {
    if (!data) return;

    let active = true;
    let running = false;

    async function markVisibleItemsRead() {
      if (!active || running || document.visibilityState !== "visible") {
        return;
      }

      running = true;

      try {
        if (tab === "notifications") {
          const ids = data!.notifications
            .filter((item) => !item.read)
            .map((item) => item.id);

          if (ids.length === 0) return;

          const signature = `notifications:${[...ids].sort().join(",")}`;

          if (acknowledged.current.has(signature)) return;

          await inboxAction({
            action: "notifications-read",
            ids,
          });

          if (!active) return;

          acknowledged.current.add(signature);

          const readIds = new Set(ids);

          setData((current) =>
            current
              ? {
                  ...current,
                  notifications: current.notifications.map((item) =>
                    readIds.has(item.id) ? { ...item, read: true } : item,
                  ),
                }
              : current,
          );

          window.dispatchEvent(new Event("chatter:inbox-changed"));
          return;
        }

        if (!peerId || !data!.lastMessageId) return;

        const conversation = data!.conversations.find(
          (item) => item.peerId === peerId,
        );

        if (!conversation?.unread) return;

        // Opening a view-once message changes this signature,
        // allowing the server to reassess the unread flag.
        const openedIds = data!.messages
          .filter((item) => item.viewOnce && item.opened)
          .map((item) => item.id)
          .sort()
          .join(",");

        const lastMessageId = data!.lastMessageId;
        const signature = `conversation:${peerId}:${lastMessageId}:${openedIds}`;

        if (acknowledged.current.has(signature)) return;

        const result = await inboxAction({
          action: "conversation-read",
          peerId,
          lastMessageId,
        });

        if (!active) return;

        acknowledged.current.add(signature);

        // Only clear the dot if the server confirms it.
        // Unopened view-once messages keep it visible.
        if (result.markedRead === true && result.unread === false) {
          setData((current) => {
            if (!current || current.lastMessageId !== lastMessageId) {
              return current;
            }

            return {
              ...current,
              conversations: current.conversations.map((item) =>
                item.peerId === peerId ? { ...item, unread: false } : item,
              ),
            };
          });

          window.dispatchEvent(new Event("chatter:inbox-changed"));
        }
      } catch (failure) {
        if (active) {
          setError(
            failure instanceof Error
              ? failure.message
              : "Couldn’t update the read status.",
          );
        }
      } finally {
        running = false;
      }
    }

    // Run after rendering, and retry when returning to this tab.
    const timer = window.setTimeout(() => {
      void markVisibleItemsRead();
    }, 0);

    function handleVisibility() {
      void markVisibleItemsRead();
    }

    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      active = false;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [data, peerId, tab]);

  async function refresh() {
    if (busyRef.current) return;

    busyRef.current = true;
    setBusy(true);
    setError("");

    try {
      const result = await fetchInbox();
      acknowledged.current.clear();
      setData(result);
      window.dispatchEvent(new Event("chatter:inbox-changed"));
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
    setNotice("");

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

  async function openNotification(id: string, storyId: string) {
    if (busyRef.current) return;

    busyRef.current = true;
    setBusy(true);
    setError("");

    try {
      await inboxAction({
        action: "notification-read",
        id,
        read: true,
      });

      window.dispatchEvent(new Event("chatter:inbox-changed"));

      router.push(`/stories/${encodeURIComponent(storyId)}`);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Couldn’t open the notification.",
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
          onClick={() => changeTab("messages")}
          className="button-secondary"
        >
          Messages · {unreadMessages} unread conversations
        </button>
        <button
          type="button"
          aria-pressed={tab === "notifications"}
          onClick={() => changeTab("notifications")}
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

      {notice && (
        <p role="status" className="mt-4 text-primary">
          {notice}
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
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void openNotification(item.id, item.storyId)}
                  className="text-primary underline disabled:opacity-50"
                >
                  Open story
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
                  <span className="ml-2 inline-flex items-center align-middle">
                    <span
                      aria-hidden="true"
                      className="size-2.5 rounded-full bg-red-500"
                    />
                    <span className="sr-only">Unread messages</span>
                  </span>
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
                <details
                  key={`conversation-settings-${peerId}`}
                  className="mt-3 rounded-lg border border-border"
                >
                  <summary className="cursor-pointer px-4 py-3 text-sm font-medium">
                    Conversation settings
                  </summary>

                  <div className="border-t border-border px-4 pb-4">
                    <RecipientKeyVerification
                      key={`recipient-${peerId}`}
                      peerId={peerId}
                    />
                  </div>
                </details>

                <div className="mt-4">
                  <button
                    type="button"
                    disabled={busy}
                    className="button-secondary"
                    onClick={() => {
                      const action = data.blockedByMe ? "unblock" : "block";

                      if (
                        action === "block" &&
                        !window.confirm(
                          "Block this user? Neither of you will be able to send new messages to the other. Existing messages will remain.",
                        )
                      ) {
                        return;
                      }

                      void act({ action, peerId }, () =>
                        setNotice(
                          action === "block"
                            ? "User blocked."
                            : "Your block was removed.",
                        ),
                      );
                    }}
                  >
                    {data.blockedByMe ? "Unblock user" : "Block user"}
                  </button>

                  {!data.canSend && (
                    <p className="mt-3 text-sm text-muted">
                      {data.blockedByMe
                        ? "You have blocked this user. Unblock them to allow messaging."
                        : "Messaging is currently unavailable for this conversation."}
                    </p>
                  )}
                </div>

                <EncryptedThread
                  key={`thread-${peerId}`}
                  peerId={peerId}
                  messages={data.messages}
                  canSend={data.canSend && !busy}
                  onSent={async () => {
                    setData(await fetchInbox());
                  }}
                  onReport={(messageId) => {
                    setReportId(messageId);
                    setReportReason("spam");
                    setNotice("");
                  }}
                />

                {reportId && (
                  <form
                    className="mb-6 rounded-lg border border-border p-4"
                    onSubmit={(event) => {
                      event.preventDefault();

                      void act(
                        {
                          action: "report",
                          peerId,
                          messageId: reportId,
                          reason: reportReason,
                        },
                        () => {
                          setReportId(null);
                          setNotice("Your report has been submitted.");
                        },
                      );
                    }}
                  >
                    <h3 className="text-lg">Report this message</h3>

                    <p className="mt-2 text-sm text-muted">
                      The selected message and your reason will be shared with
                      Chatter’s administrator for review.
                    </p>

                    <label htmlFor="report-reason" className="form-label mt-4">
                      Reason
                    </label>

                    <select
                      id="report-reason"
                      value={reportReason}
                      onChange={(event) => setReportReason(event.target.value)}
                      disabled={busy}
                      className="form-input"
                    >
                      <option value="spam">Spam or scam</option>
                      <option value="harassment">Harassment</option>
                      <option value="threats">Threats</option>
                      <option value="other">Other</option>
                    </select>

                    <div className="mt-4 flex gap-3">
                      <button
                        type="submit"
                        disabled={busy}
                        className="button-primary"
                      >
                        Submit report
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setReportId(null)}
                        className="button-secondary"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </section>
  );
}
