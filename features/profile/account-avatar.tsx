"use client";

import { useEffect, useState } from "react";
import { doc, getFirestore, onSnapshot } from "firebase/firestore";
import ProfileImage from "@/components/ui/profile-image";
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

  return (
    <ProfileImage
      src={photo.userId === userId ? photo.url : ""}
      alt=""
      fallback={initials}
      className="size-10 text-sm font-semibold"
    />
  );
}
