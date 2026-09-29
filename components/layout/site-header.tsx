"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import type { User } from "firebase/auth";
import { Menu, X } from "lucide-react";
import { getFirebaseAuth } from "@/lib/firebase";

type SessionState =
  | { status: "loading" }
  | { status: "ready"; user: User | null }
  | { status: "error" };

const visitorNavigation = [
  { label: "Explore", href: "/#stories" },
  { label: "For writers", href: "/#writers" },
  { label: "Our story", href: "/#about" },
];

const memberNavigation = [
  { label: "Feed", href: "/feed" },
  { label: "Explore", href: "/explore" },
];

export default function SiteHeader() {
  const [session, setSession] = useState<SessionState>({
    status: "loading",
  });
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let active = true;
    let unsubscribe: () => void = () => {};

    try {
      unsubscribe = onAuthStateChanged(
        getFirebaseAuth(),
        (user) => {
          if (active) {
            setSession({ status: "ready", user });
          }
        },
        () => {
          if (active) {
            setSession({ status: "error" });
          }
        },
      );
    } catch {
      queueMicrotask(() => {
        if (active) {
          setSession({ status: "error" });
        }
      });
    }

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const user = session.status === "ready" ? session.user : null;

  const navigation = user ? memberNavigation : visitorNavigation;

  const initials =
    user?.displayName
      ?.split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase() || "R";

  function closeMenu() {
    setMenuOpen(false);
  }

  function accountActions(mobile = false) {
    if (session.status === "loading") {
      return (
        <span role="status" className="text-sm text-muted">
          Loading account…
        </span>
      );
    }

    if (session.status === "error") {
      return (
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="button-secondary"
        >
          Retry account
        </button>
      );
    }

    if (user) {
      return (
        <>
          <Link href="/write" onClick={closeMenu} className="button-primary">
            Write a story
          </Link>

          <Link
            href="/profile"
            onClick={closeMenu}
            className="flex min-h-11 items-center justify-center
              gap-3 rounded-md px-2 text-sm font-medium
              text-primary hover:bg-surface-muted"
          >
            {!mobile && (
              <span
                aria-hidden="true"
                className="flex size-10 items-center justify-center
                  rounded-full bg-surface-muted text-sm font-semibold"
              >
                {initials}
              </span>
            )}

            <span>Profile</span>
          </Link>
        </>
      );
    }

    return (
      <>
        <Link
          href="/login"
          onClick={closeMenu}
          className={
            mobile
              ? "button-secondary"
              : "inline-flex min-h-11 items-center text-sm font-medium hover:underline"
          }
        >
          Log in
        </Link>

        <Link href="/signup" onClick={closeMenu} className="button-primary">
          Get started
        </Link>
      </>
    );
  }

  return (
    <header className="sticky top-0 z-50 border-b border-border bg-background">
      <div
        className="page-container flex min-h-20 items-center
        justify-between gap-6"
      >
        <Link
          href={user ? "/feed" : "/"}
          aria-label={user ? "Chatter feed" : "Chatter home"}
          onClick={closeMenu}
          className="brand"
        >
          chatter.
        </Link>

        <nav
          aria-label="Main navigation"
          className="hidden items-center gap-8 md:flex"
        >
          {navigation.map((item) => (
            <Link
              key={item.label}
              href={item.href}
              className="inline-flex min-h-11 items-center text-sm
                font-medium transition-colors hover:text-primary"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-5 md:flex">
          {accountActions()}
        </div>

        <button
          ref={menuButtonRef}
          type="button"
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          aria-expanded={menuOpen}
          aria-controls="mobile-navigation"
          onClick={() => setMenuOpen((open) => !open)}
          className="flex size-11 items-center justify-center
            rounded-md border border-border md:hidden"
        >
          {menuOpen ? (
            <X size={21} aria-hidden="true" />
          ) : (
            <Menu size={21} aria-hidden="true" />
          )}
        </button>
      </div>

      {menuOpen && (
        <nav
          id="mobile-navigation"
          aria-label="Mobile navigation"
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              closeMenu();
              menuButtonRef.current?.focus();
            }
          }}
          className="max-h-[calc(100dvh-5rem)] overflow-y-auto
            border-t border-border md:hidden"
        >
          <div className="page-container flex flex-col gap-2 py-5">
            {navigation.map((item) => (
              <Link
                key={item.label}
                href={item.href}
                onClick={closeMenu}
                className="rounded-md px-3 py-3 text-sm
                  font-medium hover:bg-surface-muted"
              >
                {item.label}
              </Link>
            ))}

            <div
              className="mt-3 grid grid-cols-2 gap-3
              border-t border-border pt-5"
            >
              {accountActions(true)}
            </div>
          </div>
        </nav>
      )}
    </header>
  );
}
