import { describe, expect, it } from "vitest";
import { nextMessageUsage } from "../../lib/message-limits";

const now = Date.UTC(2026, 9, 1, 12);

describe("message limits", () => {
  it("rejects the eleventh message within a minute", () => {
    expect(() =>
      nextMessageUsage(
        {
          minuteStart: now - 1000,
          minuteCount: 10,
          day: "2026-10-01",
          dayCount: 10,
        },
        now,
      ),
    ).toThrow(/too quickly/);
  });

  it("keeps the daily limit after the minute window resets", () => {
    expect(() =>
      nextMessageUsage(
        {
          minuteStart: now - 61_000,
          minuteCount: 10,
          day: "2026-10-01",
          dayCount: 100,
        },
        now,
      ),
    ).toThrow(/today/);
  });

  it("resets the daily allowance on a new UTC date", () => {
    const next = nextMessageUsage(
      {
        minuteStart: now - 86_400_000,
        minuteCount: 10,
        day: "2026-09-30",
        dayCount: 100,
      },
      now,
    );

    expect(next.minuteCount).toBe(1);
    expect(next.dayCount).toBe(1);
    expect(next.day).toBe("2026-10-01");
  });

  it("does not reset the minute allowance at midnight", () => {
    const midnight = Date.UTC(2026, 9, 2);

    expect(() =>
      nextMessageUsage(
        {
          minuteStart: midnight - 10_000,
          minuteCount: 10,
          day: "2026-10-01",
          dayCount: 20,
        },
        midnight,
      ),
    ).toThrow(/too quickly/);
  });
});
