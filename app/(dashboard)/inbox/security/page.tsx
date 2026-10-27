import type { Metadata } from "next";
import InboxKeySetup from "@/features/inbox/inbox-key-setup";

export const metadata: Metadata = {
  title: "Messaging keys",
  robots: { index: false, follow: false },
};

export default function InboxSecurityPage() {
  return (
    <main className="mx-auto max-w-2xl px-5 py-10 sm:px-8">
      <InboxKeySetup />
    </main>
  );
}
