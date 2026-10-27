import { getFirebaseAuth } from "@/lib/firebase";
import type { EncryptedMessage, MessageContext } from "@/lib/inbox-crypto";

export type InboxConversation = {
  peerId: string;
  name: string;
  preview: string;
  unread: boolean;
};

export type InboxNotification = {
  id: string;
  storyId: string;
  text: string;
  read: boolean;
};

export type InboxMessage = {
  id: string;
  text: string;
  mine: boolean;
  encrypted?: EncryptedMessage;
  context?: MessageContext;
  viewOnce?: boolean;
  opened?: boolean;
};

export type InboxData = {
  conversations: InboxConversation[];
  notifications: InboxNotification[];
  messages: InboxMessage[];
  peerName: string;
  lastMessageId: string | null;
  blockedByMe: boolean;
  canSend: boolean;
};

export async function authenticatedRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const auth = getFirebaseAuth();
  await auth.authStateReady();

  const user = auth.currentUser;

  if (!user) throw new Error("Please log in to continue.");

  const headers = new Headers(options.headers);
  headers.set("Authorization", `Bearer ${await user.getIdToken()}`);

  const response = await fetch(path, {
    ...options,
    headers,
    cache: "no-store",
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || "Couldn’t complete your request.");
  }

  if (auth.currentUser?.uid !== user.uid) {
    throw new Error("Your account changed. Refresh before continuing.");
  }

  return data as T;
}

export type InboxActionResult = {
  ok: boolean;
  markedRead?: boolean;
  unread?: boolean;
};

export function inboxAction(body: Record<string, unknown>) {
  return authenticatedRequest<InboxActionResult>("/api/inbox", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}
