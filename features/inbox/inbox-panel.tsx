"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, Suspense } from "react";
import {
  ArrowLeft,
  MessageCircle,
  Search,
  MoreHorizontal,
  MessageCirclePlus,
  Bell,
  RefreshCw,
  ChevronDown,
} from "lucide-react";
import ChatAvatar from "./chat-avatar";
import EncryptedThread from "@/features/inbox/encrypted-thread";
import RecipientKeyVerification from "@/features/inbox/recipient-key-verification";
import { authenticatedRequest, inboxAction } from "@/lib/inbox-client";
import type { InboxData as BaseInboxData } from "@/lib/inbox-client";
type InboxData = Omit<BaseInboxData, "conversations" | "messages"> & {
  conversations: (BaseInboxData["conversations"][number] & {
    avatarUrl?: string;
    updatedAt?: string | null;
  })[];
  messages: (BaseInboxData["messages"][number] & {
    createdAt?: string | null;
  })[];
  peerAvatarUrl?: string;
};
type Presentation = {
  people: Record<
    string,
    { name: string; avatarUrl: string; updatedAt: string | null }
  >;
  times: Record<string, string | null>;
};
function relativeTime(value?: string | null) {
  if (!value) return "";
  const elapsed = Math.max(0, Date.now() - new Date(value).getTime());
  if (!Number.isFinite(elapsed)) return "";
  const minutes = Math.floor(elapsed / 60000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h`;
  if (minutes < 10080) return `${Math.floor(minutes / 1440)}d`;
  return `${Math.floor(minutes / 10080)}w`;
}

export default function InboxPanel({ peerId }: { peerId?: string }) {
  return (
    <Suspense fallback={<p role="status">Loading messages…</p>}>
      <InboxPanelContent key={peerId ?? "list"} peerId={peerId} />
    </Suspense>
  );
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

  const [threadReady, setThreadReady] = useState(false);
  const [data, setData] = useState<InboxData | null>(null);
  const [search, setSearch] = useState("");
  const [conversationFilter, setConversationFilter] = useState<
    "all" | "unread"
  >("all");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reportId, setReportId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState("spam");

  const busyRef = useRef(false);
  const acknowledged = useRef(new Set<string>());

  const fetchInbox = useCallback(async () => {
    const suffix = peerId ? `?with=${encodeURIComponent(peerId)}` : "";

    const [base, presentation] = await Promise.all([
      authenticatedRequest<BaseInboxData>(`/api/inbox${suffix}`),
      authenticatedRequest<Presentation>(
        `/api/inbox/presentation${suffix}`,
      ).catch(() => null),
    ]);
    return {
      ...base,
      peerAvatarUrl: peerId
        ? presentation?.people[peerId]?.avatarUrl
        : undefined,
      conversations: base.conversations.map((item) => ({
        ...item,
        avatarUrl: presentation?.people[item.peerId]?.avatarUrl,
        updatedAt: presentation?.people[item.peerId]?.updatedAt,
      })),
      messages: base.messages.map((item) => ({
        ...item,
        createdAt: presentation?.times[item.id],
      })),
    } satisfies InboxData;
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

        if (!peerId || !threadReady || !data!.lastMessageId) return;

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
  }, [data, peerId, tab, threadReady]);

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

  const filteredConversations =
    data?.conversations.filter((conversation) => {
      const matchesSearch = conversation.name
        .toLowerCase()
        .includes(search.trim().toLowerCase());

      const matchesFilter = conversationFilter === "all" || conversation.unread;

      return matchesSearch && matchesFilter;
    }) ?? [];

  const unreadMessages =
    data?.conversations.filter((item) => item.unread).length ?? 0;
  const unreadNotifications =
    data?.notifications.filter((item) => !item.read).length ?? 0;

  return (
    <section className="chat-inbox">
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
      <div className="chat-columns">
        <aside
          className={`chat-list ${peerId && tab === "messages" ? "mobile-hidden" : ""}`}
          aria-label="Inbox"
        >
          <header className="chat-list-header">
            <div className="chat-list-heading">
              <h1>{tab === "messages" ? "Chat" : "Notifications"}</h1>
              <div className="chat-list-tools">
                {tab === "messages" && (
                  <div className="chat-filter">
                    <select
                      aria-label="Filter conversations"
                      value={conversationFilter}
                      onChange={(e) =>
                        setConversationFilter(
                          e.target.value === "unread" ? "unread" : "all",
                        )
                      }
                    >
                      <option value="all">All</option>
                      <option value="unread">Unread</option>
                    </select>
                    <ChevronDown size={18} />
                  </div>
                )}
                <button
                  className="chat-icon-button"
                  title={tab === "messages" ? "Notifications" : "Messages"}
                  aria-label={tab === "messages" ? "Notifications" : "Messages"}
                  onClick={() =>
                    changeTab(tab === "messages" ? "notifications" : "messages")
                  }
                >
                  {tab === "messages" ? (
                    <Bell size={20} />
                  ) : (
                    <MessageCircle size={20} />
                  )}
                  {(tab === "messages" ? unreadNotifications : unreadMessages) >
                    0 && <span className="chat-unread-dot" />}
                </button>
                <Link
                  href="/explore"
                  className="chat-icon-button chat-new"
                  title="New chat: find an author"
                  aria-label="New chat: find an author"
                >
                  <MessageCirclePlus size={23} />
                </Link>
              </div>
            </div>
            {tab === "messages" && (
              <label className="chat-search">
                <Search size={21} />
                <span className="sr-only">Search conversations</span>
                <input
                  type="search"
                  placeholder="Search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </label>
            )}
          </header>
          <div className="chat-list-scroll">
            {!data && (
              <p className="chat-empty-list" role="status">
                {error ? "Could not load messages." : "Loading messages…"}
              </p>
            )}
            {data && tab === "messages" && (
              <nav aria-label="Conversations">
                {filteredConversations.length === 0 && (
                  <p className="chat-empty-list">
                    {search
                      ? "No matching conversations."
                      : conversationFilter === "unread"
                        ? "You’re all caught up."
                        : "Find an author to start your first conversation."}
                  </p>
                )}
                {filteredConversations.map((item) => (
                  <Link
                    key={item.peerId}
                    href={`/inbox?with=${encodeURIComponent(item.peerId)}`}
                    aria-current={peerId === item.peerId ? "page" : undefined}
                    className={`chat-row ${peerId === item.peerId ? "is-selected" : ""}`}
                  >
                    <ChatAvatar
                      name={item.name}
                      src={item.avatarUrl}
                      size={54}
                    />
                    <div className="chat-row-copy">
                      <div className="chat-row-title">
                        <strong>{item.name}</strong>
                        <time
                          dateTime={item.updatedAt ?? undefined}
                          title={
                            item.updatedAt
                              ? new Date(item.updatedAt).toLocaleString()
                              : undefined
                          }
                        >
                          {relativeTime(item.updatedAt)}
                        </time>
                      </div>
                      <div className="chat-row-preview">
                        <span>
                          {item.preview === "Encrypted message"
                            ? "Message"
                            : item.preview || "Start a conversation"}
                        </span>
                        {item.unread && (
                          <span className="chat-unread-dot">
                            <span className="sr-only">Unread messages</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </Link>
                ))}
              </nav>
            )}
            {data && tab === "notifications" && (
              <div>
                {data.notifications.length === 0 && (
                  <p className="chat-empty-list">No notifications yet.</p>
                )}
                {data.notifications.map((item) => (
                  <button
                    key={item.id}
                    disabled={busy}
                    className="chat-notification"
                    onClick={() => void openNotification(item.id, item.storyId)}
                  >
                    <MessageCircle size={23} />
                    <span>{item.text}</span>
                    {!item.read && <span className="chat-unread-dot" />}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="chat-list-footer">
            <button
              className="chat-icon-button"
              title="Refresh inbox"
              aria-label="Refresh inbox"
              disabled={busy}
              onClick={() => void refresh()}
            >
              <RefreshCw size={17} />
            </button>
          </div>
        </aside>
        <section
          className={`chat-conversation ${!peerId || tab !== "messages" ? "mobile-hidden" : ""}`}
          aria-label="Conversation"
        >
          {!peerId || tab !== "messages" ? (
            <div className="chat-empty">
              <span className="chat-empty-icon">
                <MessageCircle size={48} strokeWidth={1.8} />
              </span>
              <h2>Start Conversation</h2>
              <p>
                Choose from your existing conversations,
                <br />
                or start a new one.
              </p>
              <Link className="chat-pill chat-primary-pill" href="/explore">
                New chat
              </Link>
            </div>
          ) : !data ? (
            <p className="chat-empty-list" role="status">
              Loading conversation…
            </p>
          ) : (
            <>
              <header className="chat-conversation-header">
                <Link
                  className="chat-icon-button chat-back"
                  href="/inbox"
                  aria-label="Back to conversations"
                >
                  <ArrowLeft size={22} />
                </Link>
                <ChatAvatar
                  name={data.peerName}
                  src={data.peerAvatarUrl}
                  size={48}
                />
                <Link
                  href={`/authors/${encodeURIComponent(peerId)}`}
                  className="chat-peer-name"
                >
                  {data.peerName}
                </Link>
                <details className="chat-options">
                  <summary
                    className="chat-icon-button"
                    aria-label="Conversation options"
                    title="Conversation options"
                  >
                    <MoreHorizontal size={26} />
                  </summary>
                  <div className="chat-options-menu">
                    <Link href={`/authors/${encodeURIComponent(peerId)}`}>
                      View profile
                    </Link>
                    <Link href="/inbox/security">Message recovery</Link>
                    <button
                      disabled={busy}
                      onClick={() => {
                        const action = data.blockedByMe ? "unblock" : "block";
                        if (
                          action === "block" &&
                          !window.confirm(
                            "Block this user? Neither of you will be able to send new messages.",
                          )
                        )
                          return;
                        void act({ action, peerId }, () =>
                          setNotice(
                            action === "block"
                              ? "User blocked."
                              : "User unblocked.",
                          ),
                        );
                      }}
                    >
                      {data.blockedByMe ? "Unblock user" : "Block user"}
                    </button>
                    <details>
                      <summary>Verify contact identity</summary>
                      <RecipientKeyVerification key={peerId} peerId={peerId} />
                    </details>
                  </div>
                </details>
              </header>
              {!data.canSend && (
                <p className="chat-feedback">
                  {data.blockedByMe
                    ? "You have blocked this user."
                    : "Messaging is unavailable for this conversation."}
                </p>
              )}
              <EncryptedThread
                key={peerId}
                peerId={peerId}
                peerName={data.peerName}
                messages={data.messages}
                canSend={data.canSend && !busy}
                onReady={setThreadReady}
                onSent={async () => {
                  setData(await fetchInbox());
                  window.dispatchEvent(new Event("chatter:inbox-changed"));
                }}
                onReport={(id) => {
                  setReportId(id);
                  setReportReason("spam");
                }}
              />
              {reportId && (
                <form
                  className="chat-report-form"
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
                        setNotice("Report submitted.");
                      },
                    );
                  }}
                >
                  <h3>Report message</h3>
                  <p>
                    The selected message and reason will be shared with
                    Chatter’s administrator.
                  </p>
                  <label htmlFor="report-reason">Reason</label>
                  <select
                    id="report-reason"
                    className="form-input"
                    value={reportReason}
                    onChange={(event) => setReportReason(event.target.value)}
                  >
                    <option value="spam">Spam or scam</option>
                    <option value="harassment">Harassment</option>
                    <option value="threats">Threats</option>
                    <option value="other">Other</option>
                  </select>
                  <button className="button-primary" disabled={busy}>
                    Submit report
                  </button>
                  <button
                    type="button"
                    className="button-secondary"
                    onClick={() => setReportId(null)}
                  >
                    Cancel
                  </button>
                </form>
              )}
            </>
          )}
        </section>
      </div>
    </section>
  );
}
