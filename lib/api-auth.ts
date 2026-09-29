import "server-only";

import { NextResponse } from "next/server";
import { getAdminAuth } from "@/lib/firebase-admin";

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function requireUserId(request: Request) {
  const authorization = request.headers.get("authorization");

  if (!authorization?.startsWith("Bearer ")) {
    throw new ApiError("Please log in to continue.", 401);
  }

  const token = authorization.slice(7).trim();

  if (!token) {
    throw new ApiError("Please log in to continue.", 401);
  }

  const auth = getAdminAuth();

  try {
    const decoded = await auth.verifyIdToken(token, true);
    return decoded.uid;
  } catch (error) {
    const code =
      typeof error === "object" && error !== null && "code" in error
        ? String(error.code)
        : "";

    if (
      [
        "auth/argument-error",
        "auth/invalid-id-token",
        "auth/id-token-expired",
        "auth/id-token-revoked",
        "auth/user-disabled",
        "auth/user-not-found",
      ].includes(code)
    ) {
      throw new ApiError("Your session expired. Please log in again.", 401);
    }

    throw error;
  }
}

export function apiErrorResponse(error: unknown, context: string) {
  if (error instanceof ApiError) {
    return NextResponse.json(
      { error: error.message },
      {
        status: error.status,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }

  console.error(context, error);

  return NextResponse.json(
    { error: "We couldn’t complete your request. Please try again." },
    {
      status: 500,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
