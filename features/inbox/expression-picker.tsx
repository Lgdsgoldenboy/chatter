"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { Search, X, Plus, Trash2 } from "lucide-react";
import { CHAT_EMOJIS, EMOJI_CATEGORIES, tonedEmoji } from "@/lib/chat-emojis";
import { deleteSticker, loadStickers } from "@/lib/sticker-library";
import type { Sticker } from "@/lib/message-content";
import styles from "./expressions.module.css";

type Props = {
  ownerId: string;
  onEmoji: (emoji: string) => void;
  onSticker: (sticker: Sticker) => void;
  onCreate: () => void;
  onClose: () => void;
};
export default function ExpressionPicker({
  ownerId,
  onEmoji,
  onSticker,
  onCreate,
  onClose,
}: Props) {
  const [tab, setTab] = useState<"emoji" | "stickers">("emoji");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState(EMOJI_CATEGORIES[0]);
  const [tone, setTone] = useState("");
  const [collection, setCollection] = useState(() => {
    try {
      return { items: loadStickers(ownerId), error: "" };
    } catch {
      return {
        items: [],
        error:
          "Saved stickers are unavailable. Check this browser’s storage settings.",
      };
    }
  });
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    search.current?.focus();
  }, []);
  const found = CHAT_EMOJIS.filter((item) =>
    query.trim()
      ? `${item.label} ${item.category} ${item.emoji}`
          .toLowerCase()
          .includes(query.trim().toLowerCase())
      : item.category === category,
  );
  return (
    <section
      className={styles.picker}
      role="region"
      aria-label="Emojis and stickers"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <div className={styles.heading}>
        <div className={styles.tabs}>
          <button
            type="button"
            aria-pressed={tab === "emoji"}
            onClick={() => setTab("emoji")}
          >
            Emojis
          </button>
          <button
            type="button"
            aria-pressed={tab === "stickers"}
            onClick={() => setTab("stickers")}
          >
            My stickers
          </button>
        </div>
        <button
          type="button"
          className={styles.icon}
          aria-label="Close picker"
          onClick={onClose}
        >
          <X size={19} />
        </button>
      </div>
      {tab === "emoji" ? (
        <>
          <label className={styles.search}>
            <Search size={17} />
            <span className="sr-only">Search emojis</span>
            <input
              ref={search}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search smile, love, Nigeria…"
              maxLength={80}
            />
          </label>
          <div className={styles.categories} aria-label="Emoji categories">
            {EMOJI_CATEGORIES.map((name) => (
              <button
                type="button"
                key={name}
                aria-pressed={!query && category === name}
                onClick={() => {
                  setCategory(name);
                  setQuery("");
                }}
              >
                {name}
              </button>
            ))}
          </div>
          <label className={styles.tone}>
            Hand skin tone
            <select
              value={tone}
              onChange={(event) => setTone(event.target.value)}
            >
              {["", "🏻", "🏼", "🏽", "🏾", "🏿"].map((value, index) => (
                <option key={value} value={value}>
                  {
                    [
                      "Default",
                      "Light",
                      "Medium-light",
                      "Medium",
                      "Medium-dark",
                      "Dark",
                    ][index]
                  }
                </option>
              ))}
            </select>
          </label>
          <div className={styles.emojiGrid} aria-label="Emoji results">
            {found.map((item) => (
              <button
                type="button"
                key={item.emoji}
                title={item.label}
                aria-label={item.label}
                onClick={() => onEmoji(tonedEmoji(item, tone))}
              >
                {tonedEmoji(item, tone)}
              </button>
            ))}
          </div>
          {!found.length && (
            <p className={styles.hint}>No emojis found. Try another word.</p>
          )}
        </>
      ) : (
        <>
          <button type="button" className={styles.create} onClick={onCreate}>
            <Plus size={18} /> Create a sticker
          </button>
          <p className={styles.hint}>
            Saved on this browser for your account. Up to 24 stickers.
          </p>
          {collection.error && (
            <p role="alert" className={styles.error}>
              {collection.error}
            </p>
          )}
          <div className={styles.stickerGrid}>
            {collection.items.map((item) => (
              <div key={item.id} className={styles.saved}>
                <button
                  type="button"
                  aria-label={`Use ${item.label}`}
                  onClick={() => onSticker(item)}
                >
                  <Image
                    src={item.dataUrl}
                    alt={item.label}
                    width={96}
                    height={96}
                    unoptimized
                  />
                </button>
                <button
                  type="button"
                  className={styles.remove}
                  aria-label={`Delete ${item.label} from saved stickers`}
                  onClick={() => {
                    try {
                      setCollection({
                        items: deleteSticker(ownerId, item.id),
                        error: "",
                      });
                    } catch {
                      setCollection((previous) => ({
                        ...previous,
                        error: "Could not delete this sticker.",
                      }));
                    }
                  }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
          {!collection.items.length && (
            <p className={styles.hint}>
              Turn a favourite photo into your first sticker.
            </p>
          )}
        </>
      )}
    </section>
  );
}
