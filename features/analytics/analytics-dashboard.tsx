"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Bookmark, Eye, Heart, MessageCircle } from "lucide-react";
import { getFirebaseAuth } from "@/lib/firebase";
import type { AnalyticsResponse } from "@/types/analytics";

type DashboardState =
  | { status: "loading" }
  | { status: "ready"; data: AnalyticsResponse }
  | { status: "error"; message: string };

export default function AnalyticsDashboard() {
  const [state, setState] = useState<DashboardState>({
    status: "loading",
  });
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    async function load() {
      try {
        const auth = getFirebaseAuth();

        await auth.authStateReady();

        const user = auth.currentUser;

        if (!user) {
          throw new Error("Please log in to view your analytics.");
        }

        const token = await user.getIdToken();

        if (cancelled) return;

        const response = await fetch("/api/analytics", {
          headers: {
            Authorization: `Bearer ${token}`,
          },
          cache: "no-store",
          signal: controller.signal,
        });

        if (!response.ok) {
          const body = await response.json();
          throw new Error(body.error || "Couldn’t load analytics.");
        }

        const data: AnalyticsResponse = await response.json();

        if (!cancelled) {
          setState({ status: "ready", data });
        }
      } catch (error) {
        if (!cancelled) {
          setState({
            status: "error",
            message:
              error instanceof Error
                ? error.message
                : "Couldn’t load analytics.",
          });
        }
      }
    }

    void load();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [revision]);

  function refresh() {
    setState({ status: "loading" });
    setRevision((current) => current + 1);
  }

  return (
    <section className="mx-auto max-w-6xl px-5 py-8 sm:px-8 lg:py-12">
      <div className="flex flex-wrap items-start justify-between gap-5">
        <div>
          <p className="eyebrow mb-4">My analytics</p>
          <h1 className="text-4xl tracking-tight sm:text-5xl">
            Your words, in numbers.
          </h1>
          <p className="mt-4 text-muted">
            See how readers engage with your stories.
          </p>
        </div>

        <button
          type="button"
          onClick={refresh}
          disabled={state.status === "loading"}
          className="button-secondary"
        >
          {state.status === "loading" ? "Loading…" : "Refresh"}
        </button>
      </div>

      {state.status === "loading" && (
        <p role="status" className="py-16 text-center text-muted">
          Gathering your story performance…
        </p>
      )}

      {state.status === "error" && (
        <p role="alert" className="mt-8 rounded-md bg-danger/5 p-5 text-danger">
          {state.message}
        </p>
      )}

      {state.status === "ready" && <AnalyticsResults data={state.data} />}
    </section>
  );
}

function AnalyticsResults({ data }: { data: AnalyticsResponse }) {
  const metrics = [
    { label: "Recorded views", value: data.totals.views, icon: Eye },
    { label: "Likes", value: data.totals.likes, icon: Heart },
    {
      label: "Comments",
      value: data.totals.comments,
      icon: MessageCircle,
    },
    {
      label: "Bookmarks",
      value: data.totals.bookmarks,
      icon: Bookmark,
    },
  ];

  if (data.stories.length === 0) {
    return (
      <div className="py-16 text-center">
        <h2 className="text-3xl">Every interaction starts with a story.</h2>
        <p className="mt-4 text-muted">
          Write your first story to begin building your readership.
        </p>
        <Link href="/write" className="button-primary mt-6">
          Write a story
        </Link>
      </div>
    );
  }

  return (
    <>
      <p className="mt-7 text-sm text-muted">
        {data.limited
          ? "Totals cover your 50 most recently updated stories."
          : `Totals cover all ${data.stories.length} of your stories.`}
      </p>

      <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map(({ label, value, icon: Icon }) => (
          <div
            key={label}
            className="rounded-lg border border-border bg-surface p-6"
          >
            <div className="flex items-center gap-3 text-muted">
              <Icon size={20} aria-hidden="true" />
              <p className="text-sm">{label}</p>
            </div>

            <p className="mt-5 font-serif text-4xl">{value.toLocaleString()}</p>
          </div>
        ))}
      </div>

      <div className="mt-6 rounded-md bg-surface-muted p-5">
        <p className="text-sm leading-relaxed text-muted">
          Views count signed-in readers from the time tracking was enabled, at
          most once per reader every 30 minutes per story. Your own visits are
          excluded. Likes, comments, and bookmarks show current totals, so
          removing them reduces the count.
        </p>
      </div>

      <h2 className="mt-10 text-3xl">Story performance</h2>

      <div
        role="region"
        aria-label="Story performance table"
        tabIndex={0}
        className="mt-5 overflow-x-auto rounded-lg border border-border"
      >
        <table className="w-full min-w-[680px] border-collapse text-sm">
          <caption className="sr-only">
            Engagement totals for your stories
          </caption>

          <thead className="bg-surface-muted">
            <tr>
              <th scope="col" className="p-4 text-left font-semibold">
                Story
              </th>
              {["Views", "Likes", "Comments", "Bookmarks"].map((label) => (
                <th
                  key={label}
                  scope="col"
                  className="p-4 text-right font-semibold"
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>

          <tbody className="divide-y divide-border">
            {data.stories.map((story) => (
              <tr key={story.id}>
                <th scope="row" className="max-w-sm p-4 text-left font-normal">
                  <Link
                    href={
                      story.status === "published"
                        ? `/stories/${story.id}`
                        : `/write/${story.id}`
                    }
                    className="font-medium hover:text-primary hover:underline"
                  >
                    {story.title}
                  </Link>

                  <span className="mt-1 block text-xs text-muted">
                    {story.status === "published" ? "Published" : "Draft"}
                  </span>
                </th>

                {[
                  story.views,
                  story.likes,
                  story.comments,
                  story.bookmarks,
                ].map((value, index) => (
                  <td key={index} className="p-4 text-right tabular-nums">
                    {value.toLocaleString()}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
