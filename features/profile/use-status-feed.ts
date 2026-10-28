"use client";
import { useEffect, useRef, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { getFirebaseAuth } from "@/lib/firebase";
import {
  activeSummary,
  markStatusSeen,
  type StatusSummary,
  type StatusFeedPage,
} from "@/lib/status-summary";

export default function useStatusFeed() {
  const [items, setItems] = useState<StatusSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [cursor, setCursor] = useState<string | null>(null);
  const [ownerId, setOwnerId] = useState<string | null>(null);
  const commands = useRef<{ refresh: () => void; more: () => void } | null>(
    null,
  );
  useEffect(() => {
    let active = true,
      generation = 0,
      pageCount = 1,
      busy = false;
    let next: string | null = null;
    let currentUid: string | null = null;
    let controller = new AbortController();
    // Keep acknowledgements made during an in-flight refresh from being overwritten.
    const acknowledgements = new Map<string, Set<string>>();
    const auth = getFirebaseAuth();
    async function load(more = false) {
      if (!active || busy || !currentUid || (more && !next)) return;
      busy = true;
      const ticket = generation;
      const uid = currentUid;
      const signal = controller.signal;
      setLoading(true);
      try {
        const user = auth.currentUser;
        if (!user || user.uid !== uid) return;
        const token = await user.getIdToken();
        const desired = more ? pageCount + 1 : pageCount;
        let after: string | null = null;
        const merged = new Map<string, StatusSummary>();
        let loaded = 0;
        do {
          const response = await fetch(
            `/api/status-feed${after ? `?after=${encodeURIComponent(after)}` : ""}`,
            {
              headers: { Authorization: `Bearer ${token}` },
              cache: "no-store",
              signal,
            },
          );
          const result = (await response
            .json()
            .catch(() => null)) as StatusFeedPage | null;
          if (!response.ok || !result)
            throw new Error("Couldn’t load statuses. Try refreshing.");
          for (const item of result.items)
            merged.set(item.id, activeSummary(item, Date.now()));
          after = result.nextCursor;
          loaded++;
        } while (after && loaded < desired);
        if (!active || ticket !== generation || auth.currentUser?.uid !== uid)
          return;
        let list = [...merged.values()].filter(
          (item) => item.isOwner || item.statuses.length > 0,
        );
        for (const [author, ids] of acknowledgements)
          for (const id of ids) list = markStatusSeen(list, author, id);
        pageCount = loaded;
        next = after;
        setCursor(after);
        setItems(list);
        setError("");
      } catch (failure) {
        if (active && ticket === generation && !signal.aborted) {
          setItems([]);
          setError(
            failure instanceof Error
              ? failure.message
              : "Couldn’t load statuses.",
          );
        }
      } finally {
        if (active && ticket === generation) {
          busy = false;
          setLoading(false);
        }
      }
    }
    commands.current = {
      refresh: () => {
        void load();
      },
      more: () => {
        void load(true);
      },
    };
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      generation++;
      controller.abort();
      controller = new AbortController();
      busy = false;
      currentUid = user?.uid ?? null;
      pageCount = 1;
      next = null;
      acknowledgements.clear();
      setOwnerId(currentUid);
      setItems([]);
      setCursor(null);
      setError("");
      if (user) void load();
      else setLoading(false);
    });
    const refresh = () => {
      if (document.visibilityState === "visible") void load();
    };
    const seen = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          viewerId: string;
          authorId: string;
          statusId: string;
        }>
      ).detail;
      if (!detail || detail.viewerId !== currentUid) return;
      const ids = acknowledgements.get(detail.authorId) ?? new Set<string>();
      ids.add(detail.statusId);
      acknowledgements.set(detail.authorId, ids);
      setItems((current) =>
        markStatusSeen(current, detail.authorId, detail.statusId),
      );
    };
    const interval = window.setInterval(refresh, 30000);
    const expiry = window.setInterval(
      () =>
        setItems((current) =>
          current
            .map((item) => activeSummary(item, Date.now()))
            .filter((item) => item.isOwner || item.statuses.length > 0),
        ),
      1000,
    );
    window.addEventListener("focus", refresh);
    window.addEventListener("chatter-status-changed", refresh);
    window.addEventListener("chatter-status-viewed", seen);
    return () => {
      active = false;
      generation++;
      controller.abort();
      unsubscribe();
      window.clearInterval(interval);
      window.clearInterval(expiry);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("chatter-status-changed", refresh);
      window.removeEventListener("chatter-status-viewed", seen);
    };
  }, []);
  return {
    items,
    loading,
    error,
    cursor,
    ownerId,
    refresh: () => commands.current?.refresh(),
    loadMore: () => commands.current?.more(),
  };
}
