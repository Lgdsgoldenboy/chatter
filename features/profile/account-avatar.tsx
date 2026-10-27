"use client";

import { useEffect, useState } from "react";
import { doc, getFirestore, onSnapshot } from "firebase/firestore";
import ProfileImage from "@/components/ui/profile-image";
import StatusRing from "@/components/ui/status-ring";
import { getFirebaseAuth } from "@/lib/firebase";
import { isProfileImageUrl } from "@/lib/profile-images";

type Props = {
  userId: string;
  initials: string;
};

export default function AccountAvatar({ userId, initials }: Props) {
  const [photo, setPhoto] = useState({
    userId: "",
    url: "",
  });
  const [statusCount, setStatusCount] = useState(0);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    async function subscribe() {
      try {
        const auth = getFirebaseAuth();
        await auth.authStateReady();

        if (!active || auth.currentUser?.uid !== userId) return;

        unsubscribe = onSnapshot(
          doc(getFirestore(auth.app), "users", userId),
          (snapshot) => {
            if (!active || auth.currentUser?.uid !== userId) return;

            const value = snapshot.data()?.avatarUrl;

            setPhoto({
              userId,
              url: isProfileImageUrl(value) ? value : "",
            });
          },
          () => {
            if (active) setPhoto({ userId, url: "" });
          },
        );
      } catch {
        if (active) setPhoto({ userId, url: "" });
      }
    }

    void subscribe();

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [userId]);

  useEffect(() => {
    let active = true;

    async function loadStatusCount() {
      const auth = getFirebaseAuth();
      const user = auth.currentUser;

      if (!user || user.uid !== userId) {
        setStatusCount(0);
        return;
      }

      try {
        const token = await user.getIdToken();
        const response = await fetch(`/api/status-feed?own=true`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });

        if (!response.ok) {
          throw new Error("Load failed");
        }

        const data = (await response.json()) as {
          items?: Array<{ expiresAt?: string[] }>;
        };

        if (active && user.uid === userId) {
          const count =
            data.items?.reduce((total, item) => {
              return (
                total +
                (Array.isArray(item.expiresAt) ? item.expiresAt.length : 0)
              );
            }, 0) ?? 0;
          setStatusCount(count);
        }
      } catch {
        if (active) setStatusCount(0);
      }
    }

    void loadStatusCount();

    const onStatusChange = () => void loadStatusCount();
    window.addEventListener("chatter-status-changed", onStatusChange);

    return () => {
      active = false;
      window.removeEventListener("chatter-status-changed", onStatusChange);
    };
  }, [userId]);

  return (
    <StatusRing count={statusCount}>
      <span className="relative inline-flex items-center justify-center">
        <ProfileImage
          src={photo.userId === userId ? photo.url : ""}
          alt=""
          fallback={initials}
          className="size-10 text-sm font-semibold"
        />
      </span>
    </StatusRing>
  );
}
