"use client";

import { useEffect } from "react";
import { getFirebaseAuth } from "@/lib/firebase";

export default function RecordView({ storyId }: { storyId: string }) {
  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    async function record() {
      try {
        const auth = getFirebaseAuth();

        await auth.authStateReady();

        const user = auth.currentUser;

        if (!user || cancelled) return;

        const token = await user.getIdToken();

        if (cancelled) return;

        const response = await fetch(
          `/api/stories/${encodeURIComponent(storyId)}/view`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
            },
            signal: controller.signal,
          },
        );

        if (!response.ok && !cancelled) {
          console.warn("The story view could not be recorded.");
        }
      } catch {
        if (!cancelled) {
          console.warn("The story view could not be recorded.");
        }
      }
    }

    void record();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [storyId]);

  return null;
}
