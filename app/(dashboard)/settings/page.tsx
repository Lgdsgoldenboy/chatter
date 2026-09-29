import type { Metadata } from "next";
import ProfilePanel from "@/features/profile/profile-panel";

export const metadata: Metadata = {
  title: "Account settings",
  robots: { index: false, follow: false },
};

export default function SettingsPage() {
  return <ProfilePanel mode="edit" />;
}
