"use client";

import { useRef, useState } from "react";
import { clearReadingHistory } from "@/lib/reading-history";

export default function ReadingHistorySettings() {
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function handleClear() {
    if (busyRef.current) return;

    if (
      !window.confirm(
        "Clear the recent reading history used for recommendations?",
      )
    ) {
      return;
    }

    busyRef.current = true;
    setBusy(true);
    setMessage("");
    setError("");

    try {
      await clearReadingHistory();
      setMessage(
        "Recommendation history cleared. Reopen or refresh your feed to update its ordering.",
      );
    } catch {
      setError("We couldn’t clear your reading history. Please try again.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="reading-history-heading"
      className="mt-12 border-t border-border pt-8"
    >
      <h2 id="reading-history-heading" className="text-2xl">
        Reading history
      </h2>

      <p className="mt-4 text-sm leading-relaxed text-muted">
        Chatter uses your 50 most recently opened stories by other writers to
        improve recommendations. Your selected interests take priority. New
        story visits will start building history again after you clear it.
      </p>

      <p className="mt-3 text-sm text-muted">
        Clearing recommendation history keeps your selected interests,
        bookmarks, and recorded analytics views.
      </p>

      <button
        type="button"
        disabled={busy}
        onClick={handleClear}
        className="button-secondary mt-5 disabled:opacity-50"
      >
        {busy ? "Clearing…" : "Clear reading history"}
      </button>

      {message && (
        <p role="status" className="mt-4 text-sm text-primary">
          {message}
        </p>
      )}

      {error && (
        <p role="alert" className="mt-4 text-sm text-danger">
          {error}
        </p>
      )}
    </section>
  );
}
