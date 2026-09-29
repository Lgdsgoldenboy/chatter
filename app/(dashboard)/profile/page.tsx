import type { Metadata } from "next";
import ProfilePanel from "@/features/profile/profile-panel";

export const metadata: Metadata = {
  title: "My profile",
  robots: { index: false, follow: false },
};

export default function ProfilePage() {
  return <ProfilePanel mode="view" />;
}
