"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { onAuthStateChanged, signOut } from "firebase/auth";
import type { User } from "firebase/auth";
import {
  CircleDashed,
  BarChart3,
  Bookmark,
  Compass,
  FileText,
  House,
  LogOut,
  Mail,
  Bell,
  Menu,
  PenLine,
  Settings,
  X,
} from "lucide-react";
import AccountAvatar from "@/features/profile/account-avatar";
import ThemeSelector from "@/components/ui/theme-selector";
async function loadFirebaseAuth() {
  const { getFirebaseAuth } = await import("@/lib/firebase");
  return getFirebaseAuth();
}

const navigation = [
  { label: "Feed", href: "/feed", icon: House, ready: true },
  { label: "Inbox", href: "/inbox", icon: Mail, ready: true },
  { label: "Status", href: "/status", icon: CircleDashed, ready: true },
  {
    label: "Write a story",
    href: "/write",
    icon: PenLine,
    ready: true,
  },
  { label: "Explore", href: "/explore", icon: Compass, ready: true },
  { label: "Bookmarks", href: "/bookmarks", icon: Bookmark, ready: true },
  { label: "My stories", href: "/my-stories", icon: FileText, ready: true },
  { label: "My analytics", href: "/analytics", icon: BarChart3, ready: true },
  { label: "Settings", href: "/settings", icon: Settings, ready: true },
];

type Session =
  { status: "loading" } | { status: "ready"; user: User } | { status: "error" };

export default function DashboardShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();

  const [session, setSession] = useState<Session>({ status: "loading" });
  const [menuOpen, setMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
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

            setSession({ status: "ready", user });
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
    setLoggingOut(true);

    try {
      const auth = await loadFirebaseAuth();
      await signOut(auth);
      router.replace("/login");
    } catch {
      setError("We couldn’t log you out. Please try again.");
      setLoggingOut(false);
    }
  }

  if (session.status === "loading") {
    return (
      <main className="grid min-h-screen place-items-center px-6">
        <p role="status" className="text-muted">
          Opening your reading space…
        </p>
      </main>
    );
  }

  if (session.status === "error") {
    return (
      <main className="page-container py-20">
        <h1 className="text-3xl">We couldn&apos;t load your session.</h1>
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

  const name = session.user.displayName || "Reader";
  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase() || "R";

  if (pathname === "/inbox" || pathname === "/status") {
    return (
      <div className="chat-workspace">
        <a className="sr-only focus:not-sr-only" href="#dashboard-content">
          Skip to content
        </a>
        <aside className="chat-rail" aria-label="Main navigation">
          <Link
            href="/feed"
            className="chat-rail-brand"
            aria-label="Chatter home"
          >
            c.
          </Link>
          <nav>
            {navigation
              .filter((item) => item.ready)
              .map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={item.label}
                    aria-label={item.label}
                    aria-current={item.href === pathname ? "page" : undefined}
                    className="chat-icon-button"
                  >
                    <Icon size={27} strokeWidth={1.8} />
                  </Link>
                );
              })}
            <Link
              href="/inbox?tab=notifications"
              className="chat-icon-button"
              title="Notifications"
              aria-label="Notifications"
            >
              <Bell size={27} strokeWidth={1.8} />
            </Link>
          </nav>
          <div className="chat-rail-bottom">
            <Link
              href="/profile"
              title="Your profile"
              aria-label="Your profile"
            >
              <AccountAvatar
                key={session.user.uid}
                userId={session.user.uid}
                initials={initials}
              />
            </Link>
            <button
              className="chat-icon-button"
              title="Log out"
              aria-label="Log out"
              disabled={loggingOut}
              onClick={handleLogout}
            >
              <LogOut size={23} />
            </button>
          </div>
          {error && (
            <p role="alert" className="text-xs text-danger">
              {error}
            </p>
          )}
        </aside>
        <main id="dashboard-content" className="chat-workspace-main">
          {children}
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <a
        href="#dashboard-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4
          focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary
          focus:px-4 focus:py-3 focus:text-primary-foreground"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-30 border-b border-border bg-background">
        <div
          className="mx-auto flex min-h-20 max-w-[1600px]
          items-center justify-between gap-4 px-5 sm:px-8"
        >
          <div className="flex items-center gap-4">
            <button
              type="button"
              aria-label={menuOpen ? "Close navigation" : "Open navigation"}
              aria-expanded={menuOpen}
              aria-controls="dashboard-navigation"
              onClick={() => setMenuOpen((open) => !open)}
              className="flex size-11 items-center justify-center
                rounded-md border border-border lg:hidden"
            >
              {menuOpen ? (
                <X size={21} aria-hidden="true" />
              ) : (
                <Menu size={21} aria-hidden="true" />
              )}
            </button>

            <Link href="/feed" className="brand">
              chatter.
            </Link>
          </div>

          <Link
            href="/profile"
            className="flex min-h-11 items-center gap-3 rounded-md"
          >
            <span className="hidden text-sm font-medium sm:block">{name}</span>
            <AccountAvatar
              key={session.user.uid}
              userId={session.user.uid}
              initials={initials}
            />
            <span className="sr-only">Your account</span>
          </Link>
        </div>
      </header>

      <div className="mx-auto grid max-w-[1600px] lg:grid-cols-[230px_1fr]">
        <aside
          id="dashboard-navigation"
          className={`${menuOpen ? "block" : "hidden"}
            border-b border-border bg-background lg:sticky lg:top-20
            lg:block lg:h-[calc(100dvh-5rem)] lg:overflow-y-auto
            lg:border-r lg:border-b-0`}
        >
          <div className="flex min-h-full flex-col p-5">
            <nav aria-label="Dashboard navigation" className="space-y-2">
              {navigation.map((item) => {
                const Icon = item.icon;
                const active =
                  pathname === item.href ||
                  pathname.startsWith(`${item.href}/`);

                if (!item.ready) {
                  return (
                    <div
                      key={item.href}
                      className="flex items-center gap-3 rounded-md
                        px-3 py-3 text-sm text-muted"
                    >
                      <Icon size={19} aria-hidden="true" />
                      <span>{item.label}</span>
                      <span className="ml-auto text-xs">Soon</span>
                    </div>
                  );
                }

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setMenuOpen(false)}
                    className={`flex items-center gap-3 rounded-md
                      px-3 py-3 text-sm font-medium transition-colors ${
                        active
                          ? "bg-surface-muted text-primary"
                          : "hover:bg-surface-muted"
                      }`}
                  >
                    <Icon size={19} aria-hidden="true" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            <div className="mt-8 border-t border-border pt-6">
              <p className="eyebrow px-3">Your reading space</p>
              <p className="mt-3 px-3 text-sm leading-relaxed text-muted">
                A little time for stories that stay with you.
              </p>
            </div>

            <div className="mt-auto pt-8">
              <div className="mb-6">
                <ThemeSelector compact />
              </div>

              {error && (
                <p role="alert" className="mb-3 text-sm text-danger">
                  {error}
                </p>
              )}

              <button
                type="button"
                disabled={loggingOut}
                onClick={handleLogout}
                className="flex min-h-11 w-full items-center gap-3
                  rounded-md px-3 py-3 text-sm text-muted
                  hover:bg-surface-muted disabled:opacity-50"
              >
                <LogOut size={19} aria-hidden="true" />
                {loggingOut ? "Logging out…" : "Log out"}
              </button>
            </div>
          </div>
        </aside>

        <main id="dashboard-content" className="min-w-0">
          {children}
        </main>
      </div>
    </div>
  );
}
