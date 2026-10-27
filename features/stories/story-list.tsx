"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { FirebaseError } from "firebase/app";
import { PenLine, Search } from "lucide-react";
import BookmarkButton from "@/features/stories/bookmark-button";
import { loadReadingHistory } from "@/lib/reading-history";
import { rankFeed } from "@/lib/feed-ranking";
import type { ReadingEntry } from "@/lib/feed-ranking";
import { loadMyProfile } from "@/lib/profile";
import {
  fetchStories,
  readingMinutes,
  storyExcerpt,
} from "@/lib/story-queries";
import type { StoryListMode, StoryRecord } from "@/lib/story-queries";
import { storyCategories } from "@/lib/stories";
import type { StoryCategory } from "@/lib/stories";

type StoryListProps = {
  mode: StoryListMode;
};

type StatusFilter = "all" | "published" | "draft";

type ListState =
  | { status: "loading" }
  | { status: "success"; stories: StoryRecord[] }
  | { status: "error"; message: string };

const statusOptions: {
  label: string;
  value: StatusFilter;
}[] = [
  { label: "All", value: "all" },
  { label: "Published", value: "published" },
  { label: "Drafts", value: "draft" },
];

export default function StoryList({ mode }: StoryListProps) {
  const mine = mode === "mine";

  const [state, setState] = useState<ListState>({
    status: "loading",
  });
  const [feedView, setFeedView] = useState<"for-you" | "latest">("for-you");
  const [interests, setInterests] = useState<StoryCategory[]>([]);
  const [preferencesFailed, setPreferencesFailed] = useState(false);
  const [history, setHistory] = useState<ReadingEntry[]>([]);
  const [historyFailed, setHistoryFailed] = useState(false);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const preferencesRequest =
          mode === "feed"
            ? loadMyProfile()
                .then((profile) => ({
                  interests: profile.details.interests,
                  failed: false,
                }))
                .catch(() => ({
                  interests: [] as StoryCategory[],
                  failed: true,
                }))
            : Promise.resolve({
                interests: [] as StoryCategory[],
                failed: false,
              });

        const historyRequest =
          mode === "feed"
            ? loadReadingHistory()
                .then((entries) => ({ entries, failed: false }))
                .catch(() => ({
                  entries: [] as ReadingEntry[],
                  failed: true,
                }))
            : Promise.resolve({
                entries: [] as ReadingEntry[],
                failed: false,
              });

        const [stories, preferences, recentHistory] = await Promise.all([
          fetchStories(mode),
          preferencesRequest,
          historyRequest,
        ]);

        if (cancelled) return;

        setInterests(preferences.interests);
        setPreferencesFailed(preferences.failed);
        setHistory(recentHistory.entries);
        setHistoryFailed(recentHistory.failed);
        setState({ status: "success", stories });
      } catch (error) {
        console.error("Story list failed:", error);

        if (cancelled) return;

        const message =
          error instanceof FirebaseError && error.code === "failed-precondition"
            ? "The story list is not ready yet. Please try again shortly."
            : "We couldn’t load the stories. Please try again.";

        setState({ status: "error", message });
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, [mode]);

  const stories = state.status === "success" ? state.stories : [];

  const personalized = !mine && feedView === "for-you";

  const orderedStories = personalized
    ? rankFeed(stories, interests, history)
    : stories;

  const queryText = search.trim().toLowerCase();

  const filtered = orderedStories.filter((story) => {
    const matchesSearch = [story.title, story.authorName, story.markdown]
      .join(" ")
      .toLowerCase()
      .includes(queryText);

    const matchesCategory = category === "All" || story.category === category;

    const matchesStatus =
      !mine || statusFilter === "all" || story.status === statusFilter;

    return matchesSearch && matchesCategory && matchesStatus;
  });

  function clearFilters() {
    setSearch("");
    setCategory("All");
    setStatusFilter("all");
  }

  return (
    <section className="mx-auto max-w-5xl px-5 py-8 sm:px-8 lg:py-12">
      <header className="flex flex-wrap items-start justify-between gap-6">
        <div className="max-w-2xl">
          <p className="eyebrow mb-4">
            {mine ? "My stories" : "Your daily reading"}
          </p>

          <h1 className="text-3xl tracking-tight sm:text-4xl lg:text-5xl">
            {mine
              ? "A home for your ideas."
              : "A little curiosity goes a long way."}
          </h1>

          <p className="mt-4 text-muted">
            {mine
              ? "Pick up a draft or revisit something you’ve shared."
              : "Explore stories and perspectives from the Chatter community."}
          </p>
        </div>

        <Link href="/write" className="button-primary">
          <PenLine size={17} aria-hidden="true" />
          {mine ? "New story" : "Write a story"}
        </Link>
      </header>

      {!mine && (
        <div className="mt-8 border-b border-border pb-4">
          <div role="group" aria-label="Feed ordering" className="flex gap-2">
            {(
              [
                { value: "for-you", label: "For you" },
                { value: "latest", label: "Latest" },
              ] as const
            ).map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={feedView === option.value}
                onClick={() => setFeedView(option.value)}
                className={`min-h-11 rounded-md px-5 text-sm font-medium ${
                  feedView === option.value
                    ? "bg-surface-muted text-primary"
                    : "text-muted hover:bg-surface"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>

          {state.status === "success" && feedView === "for-you" && (
            <div className="mt-4 space-y-2 text-sm text-muted">
              <p role="status">
                {interests.length > 0
                  ? `Your selected interests come first: ${interests.join(", ")}.`
                  : history.length > 0
                    ? "Your recent reading helps order this feed."
                    : "Showing the latest stories. Choose interests or open stories to personalize your feed."}

                {interests.length > 0 && history.length > 0 && (
                  <> Recent reading also helps order your recommendations.</>
                )}
              </p>

              {(preferencesFailed || historyFailed) && (
                <p role="status">
                  Some personalization data couldn’t load. Using the available
                  preferences, then the latest stories.{" "}
                  <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="text-primary underline"
                  >
                    Retry
                  </button>
                </p>
              )}

              <Link
                href="/settings"
                className="inline-block text-primary underline"
              >
                Manage interests and reading history
              </Link>
            </div>
          )}
        </div>
      )}

      {mine && (
        <div
          role="group"
          aria-label="Filter stories by publication status"
          className="mt-8 flex flex-wrap gap-2 border-b border-border pb-4"
        >
          {statusOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={statusFilter === option.value}
              onClick={() => setStatusFilter(option.value)}
              className={`min-h-11 rounded-md px-5 text-sm font-medium ${
                statusFilter === option.value
                  ? "bg-surface-muted text-primary"
                  : "text-muted hover:bg-surface"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      )}

      <div className="mt-7 flex flex-col gap-4 sm:flex-row">
        <div className="relative flex-1">
          <label htmlFor="story-search" className="sr-only">
            Search loaded stories
          </label>

          <Search
            size={18}
            aria-hidden="true"
            className="pointer-events-none absolute left-4 top-1/2
              -translate-y-1/2 text-muted"
          />

          <input
            id="story-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={mine ? "Search your stories" : "Search stories"}
            className="form-input pl-12"
          />
        </div>

        <div className="sm:w-52">
          <label htmlFor="category-filter" className="sr-only">
            Filter by category
          </label>
          <select
            id="category-filter"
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

      {state.status === "loading" && (
        <p role="status" className="py-16 text-center text-muted">
          Loading stories…
        </p>
      )}

      {state.status === "error" && (
        <div className="py-12">
          <p role="alert" className="text-danger">
            {state.message}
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
          <div className="mt-5 border-b border-border pb-4">
            <p role="status" className="text-sm text-muted">
              {filtered.length} {filtered.length === 1 ? "story" : "stories"}
            </p>
            <p className="mt-1 text-xs text-muted">
              {personalized && (interests.length > 0 || history.length > 0)
                ? "Personalized ordering within the 50 most recently updated stories."
                : "Showing up to 50 recently updated stories."}{" "}
              Search and filters apply to this list.
            </p>
          </div>

          {filtered.length === 0 ? (
            <div className="py-16 text-center">
              <h2 className="text-3xl">
                {stories.length === 0
                  ? mine
                    ? "Your first story starts here."
                    : "A new chapter is waiting."
                  : "No matching stories."}
              </h2>

              <p className="mx-auto mt-4 max-w-md text-muted">
                {stories.length === 0
                  ? mine
                    ? "Start a draft and give your idea a little room to grow."
                    : "There are no published stories yet. You could write the first."
                  : "Try another search or clear your filters."}
              </p>

              {stories.length === 0 ? (
                <Link href="/write" className="button-primary mt-6">
                  Write a story
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="button-secondary mt-6"
                >
                  Clear filters
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-border">
              {filtered.map((story) => {
                const href = mine
                  ? `/write/${story.id}`
                  : `/stories/${story.id}`;

                const initials = story.authorName
                  .split(/\s+/)
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((part) => part[0])
                  .join("")
                  .toUpperCase();

                return (
                  <article key={story.id} className="py-7">
                    <div className="mb-4 flex flex-wrap items-center gap-3">
                      <span
                        aria-hidden="true"
                        className="flex size-9 items-center justify-center
                          rounded-full bg-surface-muted text-xs
                          font-semibold text-primary"
                      >
                        {initials || "CW"}
                      </span>

                      <Link
                        href={`/authors/${encodeURIComponent(story.authorId)}`}
                        className="text-sm font-medium text-primary hover:underline"
                      >
                        {story.authorName}
                      </Link>

                      {mine && (
                        <span
                          className="rounded-full bg-surface-muted
                          px-3 py-1 text-xs text-primary"
                        >
                          {story.status === "draft" ? "Draft" : "Published"}
                        </span>
                      )}
                    </div>

                    <h2 className="text-2xl tracking-tight sm:text-3xl">
                      <Link
                        href={href}
                        className="hover:text-primary hover:underline
                          hover:underline-offset-4"
                      >
                        {story.title}
                      </Link>
                    </h2>

                    <p className="mt-3 max-w-3xl text-muted">
                      {storyExcerpt(story.markdown) ||
                        "An idea waiting for its next sentence."}
                    </p>

                    <div className="mt-5 flex flex-wrap items-center gap-3">
                      <span
                        className="rounded-full bg-surface-muted
                        px-3 py-1 text-xs text-primary"
                      >
                        {story.category}
                      </span>

                      <span className="text-xs text-muted">
                        {readingMinutes(story.markdown)} min read
                      </span>

                      {story.updatedAt && (
                        <span className="text-xs text-muted">
                          Updated{" "}
                          {story.updatedAt.toLocaleDateString("en-GB", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </span>
                      )}
                    </div>

                    {!mine && (
                      <div className="mt-5">
                        <BookmarkButton storyId={story.id} />
                      </div>
                    )}

                    {mine && (
                      <div className="mt-5 flex flex-wrap gap-3">
                        <Link href={href} className="button-secondary">
                          {story.status === "draft"
                            ? "Continue writing"
                            : "Edit story"}
                        </Link>

                        {story.status === "published" && (
                          <Link
                            href={`/stories/${story.id}`}
                            className="button-secondary"
                          >
                            Read story
                          </Link>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
}
