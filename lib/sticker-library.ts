"use client";

import { getFirebaseAuth } from "@/lib/firebase";
import { readSticker, packSticker, type Sticker } from "@/lib/message-content";
export type SavedSticker = Sticker & { id: string };
const LIMIT = 24;
function storageKey(uid: string) {
  if (getFirebaseAuth().currentUser?.uid !== uid)
    throw new Error("Your account changed. Reopen messages.");
  return `chatter:stickers:v1:${uid}`;
}
export function loadStickers(uid: string): SavedSticker[] {
  const key = storageKey(uid);
  const raw = localStorage.getItem(key);
  if (!raw) return [];
  if (raw.length > 240000)
    throw new Error("Your saved sticker collection is too large.");
  const list: unknown = JSON.parse(raw);
  if (!Array.isArray(list)) throw new Error("Could not read saved stickers.");
  return list.slice(0, LIMIT).flatMap((item) => {
    if (
      !item ||
      typeof item.id !== "string" ||
      !/^[a-zA-Z0-9-]{1,64}$/.test(item.id) ||
      typeof item.content !== "string"
    )
      return [];
    const sticker = readSticker(item.content);
    return sticker ? [{ ...sticker, id: item.id }] : [];
  });
}
export function saveSticker(uid: string, sticker: Sticker): SavedSticker[] {
  const list = loadStickers(uid);
  if (list.some((item) => item.dataUrl === sticker.dataUrl)) return list;
  if (list.length >= LIMIT)
    throw new Error("You have 24 stickers. Delete one before saving another.");
  const next = [{ ...sticker, id: crypto.randomUUID() }, ...list];
  localStorage.setItem(
    storageKey(uid),
    JSON.stringify(
      next.map((item) => ({ id: item.id, content: packSticker(item) })),
    ),
  );
  return next;
}
export function deleteSticker(uid: string, id: string): SavedSticker[] {
  const next = loadStickers(uid).filter((item) => item.id !== id);
  localStorage.setItem(
    storageKey(uid),
    JSON.stringify(
      next.map((item) => ({ id: item.id, content: packSticker(item) })),
    ),
  );
  return next;
}
