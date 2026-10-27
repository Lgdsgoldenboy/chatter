"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import type { User } from "firebase/auth";
import { getFirebaseAuth } from "@/lib/firebase";

type Relationship = {
  followers: number;
  following: number;
  isFollowing: boolean;
  followsYou: boolean;
  isFriend: boolean;
  isSelf: boolean;
};

type Session =
  | { status: "loading" }
  | { status: "ready"; user: User | null }
  | { status: "error" };

type Props = {
  userId?: string;
};

export default function FollowControls({ userId }: Props) {
  const [session, setSession] = useState<Session>({
    status: "loading",
  });

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    async function subscribe() {
      try {
        const auth = getFirebaseAuth();

        if (!active) return;

        unsubscribe = onAuthStateChanged(
          auth,
          (user) => {
            if (active) setSession({ status: "ready", user });
          },
          () => {
            if (active) setSession({ status: "error" });
          },
        );
      } catch {
        if (active) setSession({ status: "error" });
      }
    }

    void subscribe();

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  if (session.status === "loading") {
    return (
      <p role="status" className="mt-4 text-sm text-muted">
        Loading followers…
      </p>
    );
  }

  if (session.status === "error") {
    return (
      <p role="alert" className="mt-4 text-sm text-danger">
        Couldn’t load your session. Refresh to try again.
      </p>
    );
  }

  const authorId = userId || session.user?.uid;

  if (!authorId) return null;

  return (
    <RelationshipControls
      key={`${authorId}:${session.user?.uid ?? "visitor"}`}
      authorId={authorId}
      user={session.user}
    />
  );
}

function RelationshipControls({
  authorId,
  user,
}: {
  authorId: string;
  user: User | null;
}) {
  const [relationship, setRelationship] = useState<Relationship | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const submitting = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    async function load() {
      try {
        const headers: Record<string, string> = {};

        if (user) {
          headers.Authorization = `Bearer ${await user.getIdToken()}`;
        }

        const response = await fetch(
          `/api/follows/${encodeURIComponent(authorId)}`,
          {
            headers,
            cache: "no-store",
            signal: controller.signal,
          },
        );

        if (!response.ok) {
          throw new Error("Couldn’t load followers. Please try again.");
        }

        const data = (await response.json()) as Relationship;

        if (active) {
          setRelationship(data);
          setError("");
        }
      } catch (loadError) {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Couldn’t load followers.",
          );
        }
      }
    }

    void load();

    return () => {
      active = false;
      controller.abort();
    };
  }, [authorId, user, attempt]);

  async function toggleFollow() {
    if (!user || !relationship || submitting.current) return;

    submitting.current = true;
    setBusy(true);
    setError("");

    const following = !relationship.isFollowing;

    try {
      const token = await user.getIdToken();

      const response = await fetch(
        `/api/follows/${encodeURIComponent(authorId)}`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ following }),
        },
      );

      const result = (await response.json()) as {
        error?: string;
      };

      if (!response.ok) {
        throw new Error(result.error || "Couldn’t update this follow.");
      }

      if (!mounted.current) return;

      // Update only after the server confirms the change.
      setRelationship((current) => {
        if (!current) return current;

        return {
          ...current,
          isFollowing: following,
          isFriend: following && current.followsYou,
          followers: Math.max(0, current.followers + (following ? 1 : -1)),
        };
      });

      // Refresh the authoritative counts.
      setAttempt((current) => current + 1);
    } catch (followError) {
      if (mounted.current) {
        setError(
          followError instanceof Error
            ? followError.message
            : "Couldn’t update this follow. Please try again.",
        );
      }
    } finally {
      submitting.current = false;

      if (mounted.current) setBusy(false);
    }
  }

  return (
    <div className="mt-4 space-y-3">
      {relationship ? (
        <>
          <p className="flex flex-wrap gap-4 text-sm text-muted">
            <span>
              <strong className="text-foreground">
                {relationship.followers.toLocaleString()}
              </strong>{" "}
              {relationship.followers === 1 ? "follower" : "followers"}
            </span>

            <span>
              <strong className="text-foreground">
                {relationship.following.toLocaleString()}
              </strong>{" "}
              following
            </span>
          </p>

          {!relationship.isSelf && (
            <div className="flex flex-wrap items-center gap-3">
              {user ? (
                <button
                  type="button"
                  onClick={toggleFollow}
                  disabled={busy}
                  aria-pressed={relationship.isFollowing}
                  className={
                    relationship.isFollowing
                      ? "button-secondary disabled:opacity-50"
                      : "button-primary disabled:opacity-50"
                  }
                >
                  {busy
                    ? "Updating…"
                    : relationship.isFollowing
                      ? "Unfollow"
                      : "Follow"}
                </button>
              ) : (
                <Link href="/login" className="button-primary">
                  Log in to follow
                </Link>
              )}

              {relationship.isFriend ? (
                <span className="rounded-full bg-surface-muted px-3 py-1 text-sm text-primary">
                  Friends
                </span>
              ) : relationship.followsYou ? (
                <span className="text-sm text-muted">Follows you</span>
              ) : null}
            </div>
          )}
        </>
      ) : !error ? (
        <p role="status" className="text-sm text-muted">
          Loading followers…
        </p>
      ) : null}

      {error && (
        <div className="space-y-2">
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>

          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setError("");
              setAttempt((current) => current + 1);
            }}
            className="text-sm underline disabled:opacity-50"
          >
            Refresh follower status
          </button>
        </div>
      )}
    </div>
  );
}
