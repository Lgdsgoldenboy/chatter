"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, signOut } from "firebase/auth";
import type { User } from "firebase/auth";
async function loadFirebaseAuth() {
  const { getFirebaseAuth } = await import("@/lib/firebase");
  return getFirebaseAuth();
}

type SessionState =
  | { status: "loading" }
  | { status: "authenticated"; user: User }
  | { status: "error" };

export default function AccountPage() {
  const router = useRouter();

  const [session, setSession] = useState<SessionState>({
    status: "loading",
  });
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;

    async function subscribeToSession() {
      try {
        const auth = await loadFirebaseAuth();

        if (cancelled) return;

        unsubscribe = onAuthStateChanged(
          auth,
          (user) => {
            if (cancelled) return;

            if (!user) {
              setSession({ status: "loading" });
              router.replace("/login");
              return;
            }

            setSession({ status: "authenticated", user });
          },
          () => {
            if (!cancelled) {
              setSession({ status: "error" });
            }
          },
        );
      } catch {
        if (!cancelled) {
          setSession({ status: "error" });
        }
      }
    }

    void subscribeToSession();

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [router]);

  async function handleLogout() {
    setError("");
    setSigningOut(true);

    try {
      const auth = await loadFirebaseAuth();
      await signOut(auth);
      router.replace("/login");
    } catch {
      setError("We couldn’t log you out. Please try again.");
      setSigningOut(false);
    }
  }

  if (session.status === "loading") {
    return (
      <main className="grid min-h-screen place-items-center px-6">
        <p role="status" className="text-muted">
          Loading your account…
        </p>
      </main>
    );
  }

  if (session.status === "error") {
    return (
      <main className="page-container py-20">
        <h1 className="text-3xl">We couldn&apos;t load your account.</h1>
        <p role="alert" className="mt-4 text-muted">
          Check your connection and try again.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="button-primary mt-6"
        >
          Try again
        </button>
      </main>
    );
  }

  const { user } = session;

  return (
    <main className="page-container py-10">
      <header className="flex flex-wrap items-center justify-between gap-5">
        <Link href="/" className="brand">
          chatter.
        </Link>

        <button
          type="button"
          onClick={handleLogout}
          disabled={signingOut}
          className="button-secondary"
        >
          {signingOut ? "Logging out…" : "Log out"}
        </button>
      </header>

      <section
        className="mx-auto mt-16 max-w-xl rounded-lg
        border border-border bg-surface p-7 sm:p-10"
      >
        <p className="eyebrow mb-4">Your account</p>

        <h1 className="text-4xl">
          Welcome{user.displayName ? `, ${user.displayName}` : ""}.
        </h1>

        <p className="mt-5 text-muted">You&apos;re signed in to Chatter.</p>

        <dl className="mt-8 border-t border-border pt-6">
          <dt className="text-sm text-muted">Email address</dt>
          <dd className="mt-1 break-words font-medium">{user.email}</dd>
        </dl>

        {error && (
          <p role="alert" className="mt-5 text-sm text-danger">
            {error}
          </p>
        )}

        <Link href="/" className="button-primary mt-8">
          Back to Chatter
        </Link>
      </section>
    </main>
  );
}
