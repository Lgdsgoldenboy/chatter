"use client";

import Link from "next/link";
import { Suspense, useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { storyCategories } from "@/lib/stories";
import { fetchExplorePage } from "@/lib/explore";
import type { ExploreCategory, ExplorePage } from "@/lib/explore";
import { readingMinutes, storyExcerpt } from "@/lib/story-queries";
import { normalizeTag } from "@/lib/story-tags";
import BookmarkButton from "@/features/stories/bookmark-button";

const categories: ExploreCategory[] = ["All", ...storyCategories];

export default function ExploreStories() {
  return (
    <Suspense fallback={<p className="p-8 text-muted">Opening Explore…</p>}>
      <ExploreContent />
    </Suspense>
  );
}

function ExploreContent() {
  const [category, setCategory] = useState<ExploreCategory>("All");
  const [search, setSearch] = useState("");
  const searchParams = useSearchParams();
  const rawTag = searchParams.get("tag") ?? "";

  let tag = "";
  let tagError = "";

  try {
    tag = rawTag ? normalizeTag(rawTag) : "";
  } catch {
    tagError = "This tag is invalid. Clear it to browse stories.";
  }

  return (
    <section className="mx-auto max-w-5xl px-5 py-8 sm:px-8 lg:py-12">
      <p className="eyebrow mb-4">Explore</p>

      <h1 className="text-4xl tracking-tight sm:text-5xl">
        Follow your curiosity.
      </h1>

      <p className="mt-4 max-w-xl text-muted">
        Find stories, ideas, and voices worth your time.
      </p>

      <div className="relative mt-8">
        <label htmlFor="explore-search" className="sr-only">
          Search loaded stories by title or author
        </label>

        <Search
          size={19}
          aria-hidden="true"
          className="pointer-events-none absolute left-4 top-1/2
            -translate-y-1/2 text-muted"
        />

        <input
          id="explore-search"
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search loaded stories by title or author"
          aria-describedby="explore-search-help"
          className="form-input pl-12"
        />
      </div>

      <p id="explore-search-help" className="mt-3 text-sm text-muted">
        Search filters the stories currently loaded. Select Load more to include
        additional stories.
      </p>

      <form action="/explore" method="get" className="mt-6">
        <label htmlFor="explore-tag" className="form-label">
          Filter by tag
        </label>

        <div className="flex flex-wrap items-center gap-3">
          <input
            key={rawTag}
            id="explore-tag"
            name="tag"
            defaultValue={rawTag}
            maxLength={60}
            placeholder="For example: poetry"
            autoCapitalize="none"
            spellCheck={false}
            className="form-input sm:max-w-xs"
          />

          <button type="submit" className="button-secondary">
            Apply tag
          </button>

          {rawTag && (
            <Link href="/explore" className="text-sm text-primary underline">
              Clear tag
            </Link>
          )}
        </div>

        {tag && (
          <p className="mt-3 text-sm text-muted">
            Showing stories tagged #{tag}.
          </p>
        )}
      </form>

      <div
        role="group"
        aria-label="Explore by topic"
        className="mt-6 flex flex-wrap gap-2"
      >
        {categories.map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={category === item}
            onClick={() => setCategory(item)}
            className={`min-h-11 rounded-full border px-4 py-2
              text-sm transition-colors ${
                category === item
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border hover:bg-surface-muted"
              }`}
          >
            {item === "All" ? "All topics" : item}
          </button>
        ))}
      </div>

      {tagError ? (
        <p role="alert" className="mt-6 text-danger">
          {tagError}
        </p>
      ) : (
        <ExploreResults
          key={`${category}:${tag}`}
          category={category}
          tag={tag}
          search={search}
          clearSearch={() => setSearch("")}
        />
      )}
    </section>
  );
}

function ExploreResults({
  category,
  tag,
  search,
  clearSearch,
}: {
  category: ExploreCategory;
  tag: string;
  search: string;
  clearSearch: () => void;
}) {
  const [page, setPage] = useState<ExplorePage | null>(null);
  const [error, setError] = useState("");
  const [loadingMore, setLoadingMore] = useState(false);
  const busyRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const result = await fetchExplorePage(category, null, tag);

        if (!cancelled) setPage(result);
      } catch (loadError) {
        console.error("Explore load failed:", loadError);

        if (!cancelled) {
          setError("We couldn’t load these stories. Please try again.");
        }
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, [category, tag]);

  async function loadMore() {
    if (!page || !page.hasMore || busyRef.current) return;

    busyRef.current = true;
    setLoadingMore(true);
    setError("");

    try {
      const nextPage = await fetchExplorePage(category, page.cursor, tag);

      setPage((current) => {
        if (!current) return nextPage;

        // Avoid duplicates if a story was updated between requests.
        const unique = new Map(
          current.stories.map((story) => [story.id, story]),
        );

        for (const story of nextPage.stories) {
          unique.set(story.id, story);
        }

        return {
          stories: Array.from(unique.values()),
          cursor: nextPage.cursor,
          hasMore: nextPage.hasMore,
        };
      });
    } catch (loadError) {
      console.error("Explore pagination failed:", loadError);
      setError("Couldn’t load more stories. Please try again.");
    } finally {
      busyRef.current = false;
      setLoadingMore(false);
    }
  }

  if (!page) {
    return (
      <div className="py-14">
        {error ? (
          <>
            <p role="alert" className="text-danger">
              {error}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="button-secondary mt-5"
            >
              Try again
            </button>
          </>
        ) : (
          <p role="status" className="text-muted">
            Finding stories…
          </p>
        )}
      </div>
    );
  }

  const keyword = search.trim().toLowerCase();

  const filtered = page.stories.filter((story) =>
    `${story.title} ${story.authorName}`.toLowerCase().includes(keyword),
  );

  return (
    <div className="mt-8">
      <div
        className="flex flex-wrap justify-between gap-3
        border-b border-border pb-4"
      >
        <p role="status" className="text-sm text-muted">
          {filtered.length} matching{" "}
          {filtered.length === 1 ? "story" : "stories"} · {page.stories.length}{" "}
          loaded
        </p>

        <span className="text-sm text-muted">Recently updated first</span>
      </div>

      {filtered.length === 0 ? (
        <div className="py-12 text-center">
          <h2 className="text-3xl">
            {page.stories.length === 0
              ? "No published stories here yet."
              : "No matches in the loaded stories."}
          </h2>

          <p className="mt-4 text-muted">
            {page.stories.length === 0
              ? "Choose another topic or share a story of your own."
              : "Try another search, or load more stories below."}
          </p>

          {keyword ? (
            <button
              type="button"
              onClick={clearSearch}
              className="button-secondary mt-5"
            >
              Clear search
            </button>
          ) : (
            <Link href="/write" className="button-primary mt-5">
              Write a story
            </Link>
          )}
        </div>
      ) : (
        <div className="divide-y divide-border">
          {filtered.map((story) => (
            <article key={story.id} className="py-7">
              <p className="mb-3 text-sm font-medium">{story.authorName}</p>

              <h2 className="text-2xl tracking-tight sm:text-3xl">
                <Link
                  href={`/stories/${story.id}`}
                  className="hover:text-primary hover:underline"
                >
                  {story.title}
                </Link>
              </h2>

              <p className="mt-3 max-w-3xl text-muted">
                {storyExcerpt(story.markdown)}
              </p>

              {story.tags.length > 0 && (
                <ul
                  aria-label="Story tags"
                  className="mt-4 flex flex-wrap gap-2"
                >
                  {story.tags.map((storyTag) => (
                    <li key={storyTag}>
                      <Link
                        href={`/explore?tag=${encodeURIComponent(storyTag)}`}
                        className="inline-flex min-h-11 items-center rounded-full
                          bg-surface-muted px-3 py-2 text-sm text-primary hover:underline"
                      >
                        #{storyTag}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}

              <div
                className="mt-5 flex flex-wrap items-center
                justify-between gap-4"
              >
                <div className="flex flex-wrap items-center gap-3">
                  <span
                    className="rounded-full bg-surface-muted
                    px-3 py-1 text-xs text-primary"
                  >
                    {story.category}
                  </span>

                  <span className="text-sm text-muted">
                    {readingMinutes(story.markdown)} min read
                  </span>
                </div>

                <BookmarkButton storyId={story.id} />
              </div>
            </article>
          ))}
        </div>
      )}

      {error && (
        <p role="alert" className="mt-5 text-sm text-danger">
          {error}
        </p>
      )}

      {page.hasMore && (
        <div className="mt-8 text-center">
          <button
            type="button"
            onClick={loadMore}
            disabled={loadingMore}
            className="button-secondary"
          >
            {loadingMore ? "Loading…" : "Load more stories"}
          </button>
        </div>
      )}
    </div>
  );
}
