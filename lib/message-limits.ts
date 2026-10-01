type MessageUsage = {
  minuteStart?: number;
  minuteCount?: number;
  day?: string;
  dayCount?: number;
};

export function nextMessageUsage(
  previous: MessageUsage,
  now: number,
): Required<MessageUsage> {
  const day = new Date(now).toISOString().slice(0, 10);

  const sameMinute =
    typeof previous.minuteStart === "number" &&
    now >= previous.minuteStart &&
    now - previous.minuteStart < 60_000;

  const minuteCount = sameMinute ? (previous.minuteCount ?? 0) : 0;
  const dayCount = previous.day === day ? (previous.dayCount ?? 0) : 0;

  if (minuteCount >= 10) {
    throw new Error(
      "You’re sending messages too quickly. Try again in a minute.",
    );
  }

  if (dayCount >= 100) {
    throw new Error(
      "You’ve reached today’s message limit. Try again tomorrow.",
    );
  }

  return {
    minuteStart: sameMinute ? previous.minuteStart! : now,
    minuteCount: minuteCount + 1,
    day,
    dayCount: dayCount + 1,
  };
}
