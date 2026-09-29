"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { fetchBookmarks } from "@/lib/bookmarks";
import type { SavedStory } from "@/lib/bookmarks";
import { readingMinutes, storyExcerpt } from "@/lib/story-queries";
import { storyCategories } from "@/lib/stories";
import BookmarkButton from "@/features/stories/bookmark-button";

type BookmarkListState =
  | { status: "loading" }
  | { status: "success"; items: SavedStory[] }
  | { status: "error" };

export default function BookmarksList() {
  const [state, setState] = useState<BookmarkListState>({
    status: "loading",
  });
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const items = await fetchBookmarks();

        if (!cancelled) {
          setState({ status: "success", items });
        }
      } catch (error) {
        console.error("Bookmarks load failed:", error);

        if (!cancelled) {
          setState({ status: "error" });
        }
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, []);

  function removeFromList(id: string) {
    setState((current) =>
      current.status === "success"
        ? {
            status: "success",
            items: current.items.filter((item) => item.id !== id),
          }
        : current,
    );
  }

  const items = state.status === "success" ? state.items : [];
  const queryText = search.trim().toLowerCase();

  const filtered = items.filter(({ story }) => {
    if (!story) {
      return !queryText && category === "All";
    }

    const matchesSearch = [story.title, story.authorName, story.category]
      .join(" ")
      .toLowerCase()
      .includes(queryText);

    return matchesSearch && (category === "All" || story.category === category);
  });

  return (
    <section className="mx-auto max-w-5xl px-5 py-8 sm:px-8 lg:py-12">
      <p className="eyebrow mb-4">Bookmarks</p>

      <h1 className="text-4xl tracking-tight sm:text-5xl">
        Your reading shelf.
      </h1>

      <p className="mt-4 text-muted">
        Good stories, saved for the right moment.
      </p>

      <div className="mt-8 grid gap-4 sm:grid-cols-[1fr_220px]">
        <div>
          <label htmlFor="bookmark-search" className="form-label">
            Search saved stories
          </label>
          <input
            id="bookmark-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Title, author, or topic"
            className="form-input"
          />
        </div>

        <div>
          <label htmlFor="bookmark-category" className="form-label">
            Category
          </label>
          <select
            id="bookmark-category"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            className="form-input"
          >
            <option value="All">All categories</option>
            {storyCategories.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>
      </div>

      <p className="mt-5 text-xs text-muted">
        Your latest 50 bookmarks, most recently saved first. Search filters this
        list.
      </p>

      {state.status === "loading" && (
        <p role="status" className="py-16 text-center text-muted">
          Loading your reading shelf…
        </p>
      )}

      {state.status === "error" && (
        <div className="py-12">
          <p role="alert" className="text-danger">
            Couldn’t load your bookmarks. Please try again.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="button-secondary mt-5"
          >
            Try again
          </button>
        </div>
      )}

      {state.status === "success" && (
        <>
          <p role="status" className="mt-5 text-sm text-muted">
            {filtered.length} {filtered.length === 1 ? "bookmark" : "bookmarks"}
          </p>

          {filtered.length === 0 ? (
            <div className="py-16 text-center">
              <h2 className="text-3xl">
                {items.length === 0
                  ? "Make room for your next great read."
                  : "No matching bookmarks."}
              </h2>

              <p className="mx-auto mt-4 max-w-md text-muted">
                {items.length === 0
                  ? "Save a story from the feed or an article page to find it here."
                  : "Try another keyword or clear your filters."}
              </p>

              {items.length === 0 ? (
                <Link href="/feed" className="button-primary mt-6">
                  Browse stories
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setCategory("All");
                  }}
                  className="button-secondary mt-6"
                >
                  Clear filters
                </button>
              )}
            </div>
          ) : (
            <div className="mt-5 divide-y divide-border border-t border-border">
              {filtered.map(({ id, story }) => (
                <article key={id} className="py-7">
                  {story ? (
                    <>
                      <p className="mb-3 text-sm text-muted">
                        {story.authorName}
                      </p>

                      <h2 className="text-2xl sm:text-3xl">
                        <Link
                          href={`/stories/${id}`}
                          className="hover:text-primary hover:underline"
                        >
                          {story.title}
                        </Link>
                      </h2>

                      <p className="mt-3 text-muted">
                        {storyExcerpt(story.markdown)}
                      </p>

                      <p className="mt-4 text-sm text-muted">
                        {story.category} · {readingMinutes(story.markdown)} min
                        read
                      </p>
                    </>
                  ) : (
                    <>
                      <h2 className="text-2xl">Story unavailable</h2>
                      <p className="mt-3 text-muted">
                        This story may have been removed or unpublished. You can
                        remove its bookmark below.
                      </p>
                    </>
                  )}

                  <div className="mt-5">
                    <BookmarkButton
                      storyId={id}
                      onRemoved={() => removeFromList(id)}
                    />
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      <p className="mt-8 border-t border-border pt-5 text-sm text-muted">
        Only you can see your bookmarks.
      </p>
    </section>
  );
}
