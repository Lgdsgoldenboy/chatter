import type { Metadata } from "next";
import StatusWorkspace from "@/features/profile/status-workspace";

export const metadata: Metadata = {
  title: "Status | Chatter",
  description: "Share moments with your followers and friends.",
};
export default async function StatusPage({
  searchParams,
}: {
  searchParams: Promise<{ author?: string; compose?: string }>;
}) {
  const query = await searchParams;
  const initialAuthor =
    typeof query.author === "string" &&
    /^[a-zA-Z0-9_-]{1,128}$/.test(query.author)
      ? query.author
      : null;
  return (
    <StatusWorkspace
      initialAuthor={initialAuthor}
      initialCompose={query.compose === "1"}
    />
  );
}
