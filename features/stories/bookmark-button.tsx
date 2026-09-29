"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getFirestore, onSnapshot } from "firebase/firestore";
import { Bookmark } from "lucide-react";
import { getFirebaseAuth } from "@/lib/firebase";
import { addBookmark, removeBookmark } from "@/lib/bookmarks";

type BookmarkButtonProps = {
  storyId: string;
  onRemoved?: () => void;
};

type BookmarkState =
  | { status: "loading" }
  | { status: "signed-out" }
  | { status: "ready"; saved: boolean }
  | { status: "error" };

export default function BookmarkButton({
  storyId,
  onRemoved,
}: BookmarkButtonProps) {
  const [state, setState] = useState<BookmarkState>({
    status: "loading",
  });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const busyRef = useRef(false);

  useEffect(() => {
    let stopBookmark: () => void = () => {};
    let stopAuth: () => void = () => {};
    let active = true;

    try {
      const auth = getFirebaseAuth();
      const db = getFirestore(auth.app);

      stopAuth = onAuthStateChanged(
        auth,
        (user) => {
          stopBookmark();

          if (!active) return;

          if (!user) {
            setState({ status: "signed-out" });
            return;
          }

          setState({ status: "loading" });

          stopBookmark = onSnapshot(
            doc(db, "users", user.uid, "bookmarks", storyId),
            (snapshot) => {
              if (active) {
                setState({
                  status: "ready",
                  saved: snapshot.exists(),
                });
              }
            },
            (listenerError) => {
              console.error("Bookmark listener failed:", listenerError);

              if (active) setState({ status: "error" });
            },
          );
        },
        () => {
          if (active) setState({ status: "error" });
        },
      );
    } catch (setupError) {
      console.error("Bookmark setup failed:", setupError);

      // Defer the error update until after effect setup.
      queueMicrotask(() => {
        if (active) setState({ status: "error" });
      });
    }

    return () => {
      active = false;
      stopBookmark();
      stopAuth();
    };
  }, [storyId]);

  async function toggleBookmark() {
    if (state.status !== "ready" || busyRef.current) return;

    const removing = state.saved;

    busyRef.current = true;
    setPending(true);
    setError("");

    try {
      if (removing) {
        await removeBookmark(storyId);
        onRemoved?.();
      } else {
        await addBookmark(storyId);
      }
    } catch (saveError) {
      console.error("Bookmark change failed:", saveError);
      setError("Couldn’t update your bookmark. Please try again.");
    } finally {
      busyRef.current = false;
      setPending(false);
    }
  }

  if (state.status === "signed-out") {
    return (
      <Link href="/login" className="button-secondary">
        <Bookmark size={17} aria-hidden="true" />
        Log in to save
      </Link>
    );
  }

  if (state.status === "error") {
    return (
      <p role="alert" className="text-sm text-danger">
        Couldn’t load bookmark status. Refresh to retry.
      </p>
    );
  }

  const saved = state.status === "ready" && state.saved;

  return (
    <div>
      <button
        type="button"
        aria-pressed={saved}
        disabled={state.status === "loading" || pending}
        onClick={toggleBookmark}
        className="button-secondary"
      >
        <Bookmark
          size={17}
          aria-hidden="true"
          fill={saved ? "currentColor" : "none"}
        />

        {pending
          ? "Updating…"
          : state.status === "loading"
            ? "Loading…"
            : saved
              ? "Saved"
              : "Save story"}
      </button>

      {error && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
