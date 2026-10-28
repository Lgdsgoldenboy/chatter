import { describe, expect, it } from "vitest";
import {
  activeSummary,
  markStatusSeen,
  unseenCount,
  initialsFor,
  type StatusSummary,
} from "../../lib/status-summary";
const status = (id: string, seen = false) => ({
  id,
  seen,
  createdAt: new Date(1000).toISOString(),
  expiresAt: new Date(3000).toISOString(),
});
const author: StatusSummary = {
  id: "author",
  name: "Paul Orieno",
  avatarUrl: "",
  isOwner: false,
  expiresAt: [],
  statuses: [status("first"), status("second")],
};

describe("viewer-specific status rings", () => {
  it("keeps the other segment unread when only one status is viewed", () => {
    const [updated] = markStatusSeen([author], "author", "first");
    expect(updated.statuses.map((item) => item.seen)).toEqual([true, false]);
    expect(unseenCount(updated)).toBe(1);
    expect(unseenCount(author)).toBe(2);
  });
  it("moves an author to viewed only after all active updates are viewed", () => {
    const updated = markStatusSeen(
      markStatusSeen([author], "author", "first"),
      "author",
      "second",
    );
    expect(unseenCount(updated[0])).toBe(0);
  });
  it("does not change another author or double-count repeat views", () => {
    const other = { ...author, id: "other" };
    const once = markStatusSeen([author, other], "author", "first");
    expect(markStatusSeen(once, "author", "first")).toEqual(once);
    expect(once[1]).toBe(other);
  });
  it("new statuses become unseen without changing existing seen segments", () => {
    const [viewed] = markStatusSeen([author], "author", "first");
    const updated = {
      ...viewed,
      statuses: [...viewed.statuses, status("new")],
    };
    expect(updated.statuses[0].seen).toBe(true);
    expect(unseenCount(updated)).toBe(2);
  });
  it("removes expired updates at the exact expiry boundary", () => {
    expect(activeSummary(author, 2999).statuses).toHaveLength(2);
    expect(activeSummary(author, 3000).statuses).toHaveLength(0);
    expect(activeSummary(author, 3000).expiresAt).toEqual([]);
  });
  it("does not include the user's own statuses in unread totals", () => {
    expect(unseenCount({ ...author, isOwner: true })).toBe(0);
  });
  it("uses compact initials when a profile photo is absent", () => {
    expect(initialsFor("Oghogho Paul Orieno")).toBe("OP");
    expect(initialsFor(" ")).toBe("R");
  });
});
