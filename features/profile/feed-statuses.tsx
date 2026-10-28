"use client";
import Link from "next/link";
import { Plus } from "lucide-react";
import ProfileImage from "@/components/ui/profile-image";
import StatusRing from "@/components/ui/status-ring";
import { initialsFor, unseenCount } from "@/lib/status-summary";
import useStatusFeed from "./use-status-feed";

export default function FeedStatuses() {
  const feed = useStatusFeed();
  return (
    <section
      className="mb-6 border-b border-border px-5 py-5 sm:px-8"
      aria-label="Status updates"
    >
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold">Moments</h2>
        <Link href="/status" className="text-sm text-primary">
          View all statuses
        </Link>
      </div>
      <div className="flex items-start gap-5 overflow-x-auto pb-2">
        {feed.items.map((item) => (
          <Link
            key={item.id}
            href={
              item.isOwner && !item.statuses.length
                ? "/status?compose=1"
                : `/status?author=${encodeURIComponent(item.id)}`
            }
            className="flex w-20 shrink-0 flex-col items-center gap-2 rounded-lg text-center"
            aria-label={`${item.isOwner ? "My status" : item.name}, ${item.isOwner ? `${item.statuses.length} updates` : `${unseenCount(item)} unseen updates`}`}
          >
            <span className="relative">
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
              {item.isOwner && (
                <span className="absolute bottom-0 right-0 rounded-full bg-primary p-1 text-primary-foreground">
                  <Plus size={14} />
                </span>
              )}
            </span>
            <span className="w-full truncate text-xs text-muted">
              {item.isOwner ? "My status" : item.name}
            </span>
          </Link>
        ))}
        {feed.loading && !feed.items.length && (
          <p role="status" className="text-sm text-muted">
            Loading moments…
          </p>
        )}
      </div>
      {feed.error && (
        <div className="mt-2 flex gap-3 text-sm">
          <p role="alert" className="text-danger">
            {feed.error}
          </p>
          <button type="button" onClick={feed.refresh} className="underline">
            Retry
          </button>
        </div>
      )}
      {feed.cursor && (
        <button
          type="button"
          disabled={feed.loading}
          onClick={feed.loadMore}
          className="mt-3 text-xs text-primary underline"
        >
          More updates
        </button>
      )}
    </section>
  );
}
