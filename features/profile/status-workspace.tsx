"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, CircleDashed, Plus, RefreshCw } from "lucide-react";
import StatusRing from "@/components/ui/status-ring";
import ProfileImage from "@/components/ui/profile-image";
import StatusPanel from "./status-panel";
import useStatusFeed from "./use-status-feed";
import {
  initialsFor,
  statusTime,
  unseenCount,
  type StatusSummary,
} from "@/lib/status-summary";
import styles from "./status-workspace.module.css";

function timeLabel(item: StatusSummary) {
  const time = statusTime(item);
  if (!time) return "Share a moment";
  const date = new Date(time);
  const today = date.toDateString() === new Date().toDateString();
  return `${today ? "Today" : "Yesterday"}, ${date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
}
function Avatar({ item }: { item: StatusSummary }) {
  return (
    <StatusRing
      count={item.statuses.length}
      seen={item.statuses.map((status) => status.seen)}
    >
      <ProfileImage
        src={item.avatarUrl}
        alt=""
        fallback={initialsFor(item.name)}
        className="size-14 text-lg"
      />
    </StatusRing>
  );
}

export default function StatusWorkspace({
  initialAuthor = null,
  initialCompose = false,
}: {
  initialAuthor?: string | null;
  initialCompose?: boolean;
}) {
  const feed = useStatusFeed();
  const [selection, setSelection] = useState<string | null>(initialAuthor);
  const [composing, setComposing] = useState(initialCompose);
  const [search, setSearch] = useState("");
  const own = feed.items.find((item) => item.isOwner);
  const selected = feed.items.find((item) => item.id === selection);
  const filtered = feed.items
    .filter(
      (item) =>
        !item.isOwner && item.name.toLowerCase().includes(search.toLowerCase()),
    )
    .sort((a, b) => statusTime(b) - statusTime(a));
  const recent = filtered.filter((item) => unseenCount(item) > 0);
  const viewed = filtered.filter((item) => unseenCount(item) === 0);
  const hasPane = composing || selection !== null;
  const close = () => {
    setComposing(false);
    setSelection(null);
  };
  const compose = () => {
    setSelection(null);
    setComposing(true);
  };

  function group(title: string, items: StatusSummary[]) {
    if (!items.length) return null;
    return (
      <section className={styles.group}>
        <h2>{title}</h2>
        <ul>
          {items.map((item) => {
            const unread = unseenCount(item);
            return (
              <li key={item.id}>
                <button
                  type="button"
                  aria-pressed={selection === item.id && !composing}
                  className={`${styles.row} ${selection === item.id && !composing ? styles.selected : ""}`}
                  onClick={() => {
                    setSelection(item.id);
                    setComposing(false);
                  }}
                >
                  <Avatar item={item} />
                  <span className={styles.rowText}>
                    <strong>{item.name}</strong>
                    <span>{timeLabel(item)}</span>
                    <span className="sr-only">
                      {unread
                        ? `${unread} unseen updates`
                        : "All updates viewed"}
                    </span>
                  </span>
                  {unread > 0 && (
                    <span className={styles.unread} aria-hidden="true">
                      {unread}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    );
  }

  return (
    <div className={`${styles.workspace} ${hasPane ? styles.hasPane : ""}`}>
      <aside className={styles.list} aria-label="Status updates">
        <header className={styles.listHeader}>
          <h1>Status</h1>
          <div className="flex gap-2">
            <button
              type="button"
              className={styles.icon}
              aria-label="Refresh statuses"
              disabled={feed.loading}
              onClick={feed.refresh}
            >
              <RefreshCw size={20} />
            </button>
            <button
              type="button"
              className={styles.icon}
              aria-label="Create a status"
              onClick={compose}
            >
              <Plus size={23} />
            </button>
          </div>
        </header>
        <div className={styles.search}>
          <label className="sr-only" htmlFor="status-search">
            Search statuses
          </label>
          <input
            id="status-search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search people"
          />
        </div>
        <div className={styles.scroll}>
          <div className={styles.ownRow}>
            <button
              type="button"
              className={styles.row}
              onClick={() => {
                if (own?.statuses.length) {
                  setSelection(own.id);
                  setComposing(false);
                } else compose();
              }}
            >
              {own ? (
                <Avatar item={own} />
              ) : (
                <span className={styles.emptyAvatar}>
                  <CircleDashed size={34} />
                </span>
              )}
              <span className={styles.rowText}>
                <strong>My status</strong>
                <span>{own ? timeLabel(own) : "Share a moment"}</span>
              </span>
            </button>
            <button
              type="button"
              className={styles.add}
              onClick={compose}
              aria-label="Add to my status"
            >
              <Plus size={18} />
            </button>
          </div>
          {feed.error && (
            <p role="alert" className="px-5 py-3 text-sm text-danger">
              {feed.error}
            </p>
          )}
          {feed.loading && (
            <p role="status" className="px-5 py-2 text-sm text-muted">
              Updating statuses…
            </p>
          )}
          {group("Recent updates", recent)}
          {group("Viewed updates", viewed)}
          {!feed.loading && !feed.error && !filtered.length && (
            <p className="px-5 py-8 text-sm text-muted">
              {search
                ? "No matching people on the loaded pages."
                : "Updates from people you follow will appear here."}
            </p>
          )}
          {feed.cursor && (
            <button
              type="button"
              disabled={feed.loading}
              onClick={feed.loadMore}
              className="mx-5 my-5 text-sm text-primary underline"
            >
              Load more people
            </button>
          )}
        </div>
        <p className={styles.footnote}>Moments disappear after 24 hours.</p>
      </aside>
      <section className={styles.pane} aria-label="Status viewer">
        {hasPane ? (
          <>
            <header className={styles.paneHeader}>
              <button
                type="button"
                className={styles.icon}
                aria-label="Back to status list"
                onClick={close}
              >
                <ArrowLeft size={22} />
              </button>
              {selected && !composing && (
                <ProfileImage
                  src={selected.avatarUrl}
                  alt=""
                  fallback={initialsFor(selected.name)}
                  className="size-10"
                />
              )}
              <div className="min-w-0">
                <h2 className="truncate font-semibold">
                  {composing
                    ? "Your next moment"
                    : selected?.isOwner
                      ? "My status"
                      : (selected?.name ?? "Status")}
                </h2>
                <p className="text-xs text-muted">
                  {composing
                    ? "Share with followers or friends"
                    : "Visible for 24 hours"}
                </p>
              </div>
              {selected && !composing && (
                <Link
                  href={`/authors/${encodeURIComponent(selected.id)}`}
                  className="ml-auto shrink-0 text-sm text-primary"
                >
                  Profile
                </Link>
              )}
            </header>
            <div className={styles.viewerScroll}>
              {composing ? (
                <StatusPanel
                  key={`compose:${feed.ownerId}`}
                  presentation="compose"
                />
              ) : selection ? (
                <StatusPanel
                  key={`${feed.ownerId}:${selection}`}
                  authorId={selection}
                  showComposer={false}
                  presentation="viewer"
                />
              ) : (
                <p className="p-8 text-muted">
                  This status has expired or is no longer available. Choose
                  another update.
                </p>
              )}
            </div>
          </>
        ) : (
          <div className={styles.empty}>
            <CircleDashed size={78} strokeWidth={1.3} aria-hidden="true" />
            <h2>Share a moment</h2>
            <p>
              Photos, videos and thoughts.
              <br />
              Here today, gone in 24 hours.
            </p>
            <button
              type="button"
              className="button-primary mt-6"
              onClick={compose}
            >
              Create a status
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
