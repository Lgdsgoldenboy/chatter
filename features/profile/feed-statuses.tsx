"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { getFirebaseAuth } from "@/lib/firebase";
import StatusPanel from "@/features/profile/status-panel";
import StatusRing from "@/components/ui/status-ring";

type StatusSummary = {
  id: string;
  name: string;
  avatarUrl: string;
  isOwner: boolean;
  expiresAt: string[];
};

export default function FeedStatuses() {
  const [items, setItems] = useState<StatusSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function load() {
      const auth = getFirebaseAuth();
      const user = auth.currentUser;

      if (!user) {
        setItems([]);
        setLoading(false);
        return;
      }

      try {
        const token = await user.getIdToken();
        const response = await fetch(`/api/status-feed`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });

        if (!response.ok) {
          throw new Error("Couldn’t load status feed");
        }

        const data = (await response.json()) as { items: StatusSummary[] };

        if (active) {
          setItems(data.items || []);
        }
      } catch {
        if (active) setItems([]);
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();

    const onStatusChange = () => void load();
    window.addEventListener("chatter-status-changed", onStatusChange);

    return () => {
      active = false;
      window.removeEventListener("chatter-status-changed", onStatusChange);
    };
  }, []);

  if (!loading && items.length === 0) return null;

  return (
    <div className="mb-6 border-b border-border pb-5">
      <div className="flex items-center gap-3 overflow-x-auto pb-2">
        {loading ? (
          <p className="text-sm text-muted">Loading status updates…</p>
        ) : (
          items.map((item) => {
            const count = item.expiresAt.length;
            const active = selectedId === item.id;
            const image = item.avatarUrl || "/images/placeholder-avatar.png";

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedId(active ? null : item.id)}
                className="flex min-w-[72px] flex-col items-center gap-2 text-center text-xs text-muted"
                aria-label={`View status for ${item.name}`}
              >
                <StatusRing count={count}>
                  <span className="relative flex size-14 items-center justify-center overflow-hidden rounded-full border border-border bg-surface">
                    <Image
                      src={image}
                      alt={item.name}
                      width={56}
                      height={56}
                      unoptimized
                      className="object-cover"
                    />
                  </span>
                </StatusRing>
                <span className="max-w-[72px] truncate">{item.name}</span>
              </button>
            );
          })
        )}
      </div>

      {selectedId && (
        <div className="mt-5">
          <StatusPanel authorId={selectedId} showComposer={false} />
        </div>
      )}
    </div>
  );
}
