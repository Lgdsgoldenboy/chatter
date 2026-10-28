import { describe, expect, it } from "vitest";
import { canAccessStatus, parseStatusComment } from "../../lib/status-activity";

const active = {
  owner: false,
  following: true,
  followsBack: false,
  blocked: false,
  audience: "followers",
  expiresAt: 2000,
  deleted: false,
};
describe("status activity access", () => {
  it("allows followers, but requires mutual following for friends", () => {
    expect(canAccessStatus(active, 1000)).toBe(true);
    expect(canAccessStatus({ ...active, audience: "friends" }, 1000)).toBe(
      false,
    );
    expect(
      canAccessStatus(
        { ...active, audience: "friends", followsBack: true },
        1000,
      ),
    ).toBe(true);
  });
  it("rejects non-followers and blocked users", () => {
    expect(canAccessStatus({ ...active, following: false }, 1000)).toBe(false);
    expect(canAccessStatus({ ...active, blocked: true }, 1000)).toBe(false);
  });
  it("allows authors without following themselves", () => {
    expect(
      canAccessStatus({ ...active, owner: true, following: false }, 1000),
    ).toBe(true);
  });
  it("rejects expiry at the exact boundary, including for authors", () => {
    expect(canAccessStatus(active, 2000)).toBe(false);
    expect(canAccessStatus({ ...active, owner: true }, 2000)).toBe(false);
    expect(canAccessStatus({ ...active, expiresAt: NaN }, 1000)).toBe(false);
  });
  it("rejects deleted statuses and invalid audiences", () => {
    expect(canAccessStatus({ ...active, deleted: true }, 1000)).toBe(false);
    expect(canAccessStatus({ ...active, audience: "public" }, 1000)).toBe(
      false,
    );
  });
});
describe("status comment validation", () => {
  const requestId = "12345678-1234-4234-8234-123456789012";
  it("trims text and preserves a valid parent ID", () => {
    expect(
      parseStatusComment({ text: "  hello  ", requestId, parentId: requestId }),
    ).toEqual({ text: "hello", requestId, parentId: requestId });
  });
  it("normalizes omitted parent IDs", () => {
    expect(
      parseStatusComment({ text: "hello", requestId }).parentId,
    ).toBeNull();
  });
  it("rejects empty, oversized and non-text comments", () => {
    for (const text of ["   ", "a".repeat(1001), 123, null])
      expect(() => parseStatusComment({ text, requestId })).toThrow();
    expect(
      parseStatusComment({ text: "a".repeat(1000), requestId }).text,
    ).toHaveLength(1000);
  });
  it("rejects malformed IDs and non-object input", () => {
    expect(() =>
      parseStatusComment({ text: "hello", requestId: "../bad" }),
    ).toThrow();
    expect(() =>
      parseStatusComment({ text: "hello", requestId, parentId: "../bad" }),
    ).toThrow();
    expect(() => parseStatusComment(null)).toThrow();
  });
});
