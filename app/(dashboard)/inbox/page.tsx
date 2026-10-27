import type { Metadata } from "next";
import InboxPanel from "@/features/inbox/inbox-panel";

export const metadata: Metadata = {
  title: "Inbox",
};

export default async function InboxPage({
  searchParams,
}: {
  searchParams: Promise<{ with?: string | string[] }>;
}) {
  const query = await searchParams;
  const peerId = typeof query.with === "string" ? query.with : undefined;

  return <InboxPanel key={peerId ?? "inbox"} peerId={peerId} />;
}
