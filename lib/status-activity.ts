export const MAX_STATUS_COMMENTS = 200;
export const MAX_COMMENTS_PER_PERSON = 30;
export const MAX_REPLY_DEPTH = 4;

export function canAccessStatus(
  input: {
    owner: boolean;
    following: boolean;
    followsBack: boolean;
    blocked: boolean;
    audience: unknown;
    expiresAt: number;
    deleted: boolean;
  },
  now = Date.now(),
) {
  return (
    Number.isFinite(input.expiresAt) &&
    input.expiresAt > now &&
    !input.deleted &&
    (input.audience === "followers" || input.audience === "friends") &&
    (input.owner ||
      (!input.blocked &&
        input.following &&
        (input.audience === "followers" || input.followsBack)))
  );
}

export function parseStatusComment(value: unknown) {
  if (!value || typeof value !== "object") throw new Error("Invalid comment.");
  const body = value as Record<string, unknown>;
  if (
    typeof body.text !== "string" ||
    !body.text.trim() ||
    body.text.trim().length > 1000
  )
    throw new Error("Write a comment between 1 and 1,000 characters.");
  if (
    typeof body.requestId !== "string" ||
    !/^[a-zA-Z0-9_-]{20,80}$/.test(body.requestId)
  )
    throw new Error("Invalid comment ID.");
  if (
    body.parentId !== null &&
    body.parentId !== undefined &&
    (typeof body.parentId !== "string" ||
      !/^[a-zA-Z0-9_-]{20,80}$/.test(body.parentId))
  )
    throw new Error("Invalid reply.");
  return {
    text: body.text.trim(),
    requestId: body.requestId,
    parentId: (body.parentId ?? null) as string | null,
  };
}

export type StatusComment = {
  id: string;
  userId: string;
  name: string;
  text: string;
  parentId: string | null;
  depth: number;
  createdAt: string;
};
export type StatusViewer = { id: string; name: string; viewedAt: string };
export type StatusActivity = {
  comments: StatusComment[];
  viewCount: number | null;
  viewers: StatusViewer[];
  nextCursor: string | null;
};
