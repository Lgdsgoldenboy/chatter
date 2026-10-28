import { createHash, timingSafeEqual } from "node:crypto";

// Pure gate, shared by the download route and its unit tests.
export function validOnceAccess(input: {
  uid: string;
  recipientId: string;
  opened: boolean;
  expiresAt: number;
  storedHash: unknown;
  token: unknown;
  now: number;
}): boolean {
  if (
    input.uid !== input.recipientId ||
    !input.opened ||
    !Number.isFinite(input.expiresAt) ||
    input.expiresAt <= input.now ||
    typeof input.storedHash !== "string" ||
    !/^[a-f0-9]{64}$/.test(input.storedHash) ||
    typeof input.token !== "string" ||
    !/^[A-Za-z0-9_-]{43}$/.test(input.token)
  )
    return false;
  const expected = Buffer.from(input.storedHash, "hex");
  return timingSafeEqual(
    expected,
    createHash("sha256").update(input.token).digest(),
  );
}
