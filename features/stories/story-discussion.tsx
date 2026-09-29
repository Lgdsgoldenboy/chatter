"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Heart, MessageCircle, RefreshCw } from "lucide-react";
import {
  deleteComment,
  loadEngagement,
  postComment,
  setStoryLiked,
} from "@/lib/story-engagement";
import type { StoryEngagement } from "@/lib/story-engagement";

type DiscussionState =
  | { status: "loading" }
  | { status: "ready"; data: StoryEngagement }
  | { status: "error" };

export default function StoryDiscussion({ storyId }: { storyId: string }) {
  const [state, setState] = useState<DiscussionState>({
    status: "loading",
  });
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const busyRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const data = await loadEngagement(storyId);

        if (!cancelled) {
          setState({ status: "ready", data });
        }
      } catch (loadError) {
        console.error("Discussion load failed:", loadError);

        if (!cancelled) {
          setState({ status: "error" });
        }
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, [storyId]);

  async function refreshDiscussion() {
    if (busyRef.current) return;

    busyRef.current = true;
    setBusy(true);
    setError("");
    setMessage("");

    try {
      const data = await loadEngagement(storyId);
      setState({ status: "ready", data });
    } catch (refreshError) {
      console.error("Discussion refresh failed:", refreshError);
      setError("Couldn’t refresh the discussion. Please try again.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function performAction(
    action: () => Promise<void>,
    successMessage: string,
    clearComment = false,
  ) {
    if (busyRef.current) return;

    busyRef.current = true;
    setBusy(true);
    setError("");
    setMessage("");

    try {
      await action();

      if (clearComment) setComment("");

      setMessage(successMessage);

      // A refresh failure must not imply that the write failed.
      try {
        const data = await loadEngagement(storyId);
        setState({ status: "ready", data });
      } catch (refreshError) {
        console.error("Discussion refresh failed:", refreshError);
        setError(
          "Your change was saved, but the discussion couldn’t refresh. Select Refresh to update it.",
        );
      }
    } catch (actionError) {
      console.error("Discussion action failed:", actionError);
      setError(
        "Couldn’t complete that action. Check your connection and try again.",
      );
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function handleComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!comment.trim()) {
      setError("Write a comment before posting.");
      return;
    }

    void performAction(
      () => postComment(storyId, comment),
      "Your comment has been posted.",
      true,
    );
  }

  if (state.status === "loading") {
    return (
      <section className="border-t border-border py-8">
        <p role="status" className="text-muted">
          Loading the conversation…
        </p>
      </section>
    );
  }

  if (state.status === "error") {
    return (
      <section className="border-t border-border py-8">
        <p role="alert" className="text-danger">
          Couldn’t load likes and comments.
        </p>

        {error && (
          <p role="alert" className="mt-3 text-sm text-danger">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={refreshDiscussion}
          disabled={busy}
          className="button-secondary mt-5"
        >
          {busy ? "Loading…" : "Try again"}
        </button>
      </section>
    );
  }

  const { data } = state;

  return (
    <section
      aria-labelledby="discussion-heading"
      className="border-t border-border py-8"
    >
      <div className="flex flex-wrap items-center gap-4">
        {data.userId ? (
          <button
            type="button"
            aria-pressed={data.liked}
            disabled={busy}
            onClick={() =>
              performAction(
                () => setStoryLiked(storyId, !data.liked),
                data.liked ? "Like removed." : "Story liked.",
              )
            }
            className="button-secondary"
          >
            <Heart
              size={18}
              aria-hidden="true"
              fill={data.liked ? "currentColor" : "none"}
            />
            {data.liked ? "Liked" : "Like"} · {data.likes}
          </button>
        ) : (
          <Link href="/login" className="button-secondary">
            <Heart size={18} aria-hidden="true" />
            Log in to like · {data.likes}
          </Link>
        )}

        <a
          href="#discussion-heading"
          className="flex min-h-11 items-center gap-2 text-sm text-muted"
        >
          <MessageCircle size={18} aria-hidden="true" />
          {data.commentCount} {data.commentCount === 1 ? "comment" : "comments"}
        </a>

        <button
          type="button"
          onClick={refreshDiscussion}
          disabled={busy}
          className="ml-auto flex min-h-11 items-center gap-2
            rounded-md px-3 text-sm text-muted hover:bg-surface-muted
            disabled:opacity-50"
        >
          <RefreshCw size={16} aria-hidden="true" />
          {busy ? "Updating…" : "Refresh"}
        </button>
      </div>

      {error && (
        <p
          role="alert"
          className="mt-5 rounded-md bg-danger/5 p-4 text-sm text-danger"
        >
          {error}
        </p>
      )}

      {message && (
        <p role="status" className="mt-5 text-sm text-primary">
          {message}
        </p>
      )}

      <h2 id="discussion-heading" className="mt-10 text-3xl">
        Join the conversation.
      </h2>

      {data.userId ? (
        <form onSubmit={handleComment} className="mt-6">
          <label htmlFor="comment-text" className="form-label">
            Your comment
          </label>

          <textarea
            id="comment-text"
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            placeholder="Share a thought or ask a thoughtful question…"
            maxLength={2000}
            required
            disabled={busy}
            aria-describedby="comment-length"
            className="form-input min-h-32"
          />

          <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
            <p id="comment-length" className="text-xs text-muted">
              {comment.length}/2,000 characters
            </p>

            <button
              type="submit"
              disabled={busy || !comment.trim()}
              className="button-primary"
            >
              Post comment
            </button>
          </div>
        </form>
      ) : (
        <p className="mt-5 text-muted">
          <Link href="/login" className="font-medium text-primary underline">
            Log in
          </Link>{" "}
          to share your thoughts.
        </p>
      )}

      <div className="mt-9">
        {data.comments.length === 0 ? (
          <p className="rounded-md bg-surface-muted p-6 text-muted">
            No comments yet. Start the conversation.
          </p>
        ) : (
          <>
            <p className="mb-4 text-xs text-muted">
              Latest comments first. Showing up to 50 comments.
            </p>

            <div className="divide-y divide-border">
              {data.comments.map((item) => (
                <article key={item.id} className="py-6">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <h3 className="font-sans text-sm font-semibold">
                        {item.authorName}
                      </h3>

                      {item.createdAt && (
                        <time
                          dateTime={item.createdAt.toISOString()}
                          className="mt-1 block text-xs text-muted"
                        >
                          {item.createdAt.toLocaleString("en-GB", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </time>
                      )}
                    </div>

                    {data.userId === item.authorId && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          if (
                            window.confirm(
                              "Delete this comment? This cannot be undone.",
                            )
                          ) {
                            void performAction(
                              () => deleteComment(storyId, item.id),
                              "Your comment was deleted.",
                            );
                          }
                        }}
                        className="min-h-11 rounded-md px-3 text-sm
                          text-danger hover:bg-danger/5
                          disabled:opacity-50"
                      >
                        Delete
                      </button>
                    )}
                  </div>

                  <p
                    className="mt-3 whitespace-pre-wrap break-words
                    [overflow-wrap:anywhere] text-base leading-relaxed"
                  >
                    {item.text}
                  </p>
                </article>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
