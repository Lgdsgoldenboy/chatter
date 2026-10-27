import type { Metadata } from "next";
import StatusPanel from "@/features/profile/status-panel";
import FollowingStatuses from "@/features/profile/following-statuses";

export const metadata: Metadata = {
  title: "Status | Chatter",
  description: "Share moments with your followers and friends.",
};

export default function StatusPage() {
  return (
    <div className="mx-auto max-w-3xl px-5 py-10 sm:px-8">
      <p className="eyebrow">Your reading community</p>

      <h1 className="mt-3 text-4xl">Status</h1>

      <p className="mt-3 text-muted">
        Share a thought, a small update, or a moment from your day.
      </p>

      <StatusPanel />

      <FollowingStatuses />
    </div>
  );
}
