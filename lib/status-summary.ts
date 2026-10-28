export type StatusMoment = {
  id: string;
  createdAt: string;
  expiresAt: string;
  seen: boolean;
};
export type StatusSummary = {
  id: string;
  name: string;
  avatarUrl: string;
  isOwner: boolean;
  expiresAt: string[];
  statuses: StatusMoment[];
};
export type StatusFeedPage = {
  items: StatusSummary[];
  nextCursor: string | null;
};

export function activeSummary(item: StatusSummary, now: number): StatusSummary {
  const statuses = item.statuses.filter(
    (status) => Date.parse(status.expiresAt) > now,
  );
  return {
    ...item,
    statuses,
    expiresAt: statuses.map((status) => status.expiresAt),
  };
}
export function unseenCount(item: StatusSummary) {
  return item.isOwner
    ? 0
    : item.statuses.filter((status) => !status.seen).length;
}
export function markStatusSeen(
  items: StatusSummary[],
  authorId: string,
  statusId: string,
) {
  return items.map((item) =>
    item.id !== authorId
      ? item
      : {
          ...item,
          statuses: item.statuses.map((status) =>
            status.id === statusId ? { ...status, seen: true } : status,
          ),
        },
  );
}
export function initialsFor(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase() || "R"
  );
}
export function statusTime(item: StatusSummary) {
  const dates = item.statuses
    .map((status) => Date.parse(status.createdAt))
    .filter(Number.isFinite);
  return dates.length ? Math.max(...dates) : 0;
}
