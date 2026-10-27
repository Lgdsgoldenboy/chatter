"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { authenticatedRequest } from "@/lib/inbox-client";
import StatusPanel from "@/features/profile/status-panel";

type Author = {
  id: string;
  displayName: string;
};

type FollowingPage = {
  items: Author[];
  nextCursor: string | null;
};

export default function FollowingStatuses() {
  const [data, setData] = useState<FollowingPage>({
    items: [],
    nextCursor: null,
  });
  const [cursor, setCursor] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Author | null>(null);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    async function load() {
      try {
        const path = cursor
          ? `/api/following?after=${encodeURIComponent(cursor)}`
          : "/api/following";

        const result = await authenticatedRequest<FollowingPage>(path, {
          signal: controller.signal,
        });

        if (active) {
          setData(result);
          setError("");
        }
      } catch (loadError) {
        if (active) {
          setData({ items: [], nextCursor: null });
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Couldn’t load the people you follow.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();

    return () => {
      active = false;
      controller.abort();
    };
  }, [cursor, revision]);

  function changePage(nextCursor: string | null) {
    setSelected(null);
    setError("");
    setLoading(true);
    setCursor(nextCursor);
    setRevision((current) => current + 1);
  }

  return (
    <section className="mt-12 border-t border-border pt-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl">People you follow</h2>

        <button
          type="button"
          disabled={loading}
          onClick={() => changePage(null)}
          className="text-sm underline disabled:opacity-50"
        >
          Refresh list
        </button>
      </div>

      <p className="mt-2 text-sm text-muted">
        Select someone to view the statuses they’ve shared with you.
      </p>

      {loading ? (
        <p role="status" className="mt-6 text-muted">
          Loading people…
        </p>
      ) : error ? (
        <p role="alert" className="mt-6 text-sm text-danger">
          {error}
        </p>
      ) : (
        <>
          {data.items.length === 0 ? (
            <p className="mt-6 text-sm text-muted">
              {cursor
                ? "No available profiles on this page."
                : "No followed profiles to show. Open an author’s profile to follow them."}
            </p>
          ) : (
            <ul className="mt-5 grid gap-3 sm:grid-cols-2">
              {data.items.map((author) => (
                <li
                  key={author.id}
                  className="rounded-lg border border-border bg-surface p-4"
                >
                  <Link
                    href={`/authors/${encodeURIComponent(author.id)}`}
                    className="font-medium hover:underline"
                  >
                    {author.displayName}
                  </Link>

                  <button
                    type="button"
                    aria-pressed={selected?.id === author.id}
                    onClick={() =>
                      setSelected((current) =>
                        current?.id === author.id ? null : author,
                      )
                    }
                    className="mt-3 block text-sm text-primary underline"
                  >
                    {selected?.id === author.id
                      ? "Close statuses"
                      : "View statuses"}
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-5 flex flex-wrap gap-4">
            {cursor && (
              <button
                type="button"
                onClick={() => changePage(null)}
                className="button-secondary"
              >
                Back to first page
              </button>
            )}

            {data.nextCursor && (
              <button
                type="button"
                onClick={() => changePage(data.nextCursor)}
                className="button-secondary"
              >
                More people
              </button>
            )}
          </div>
        </>
      )}

      {selected && (
        <div className="mt-8 rounded-xl border border-border bg-surface p-5">
          <h3 className="text-xl">{selected.displayName}</h3>

          <StatusPanel key={selected.id} authorId={selected.id} />
        </div>
      )}
    </section>
  );
}
