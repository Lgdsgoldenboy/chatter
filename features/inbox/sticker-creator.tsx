"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { validStickerImage, type Sticker } from "@/lib/message-content";
import styles from "./expressions.module.css";

type Props = {
  onClose: () => void;
  onUse: (sticker: Sticker, save: boolean) => void;
};
export default function StickerCreator({ onClose, onUse }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const bitmapRef = useRef<ImageBitmap | null>(null);
  const operation = useRef(0);
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  const [zoom, setZoom] = useState(1);
  const [x, setX] = useState(50);
  const [y, setY] = useState(50);
  const [caption, setCaption] = useState("");
  const [label, setLabel] = useState("");
  const [shape, setShape] = useState("rounded");
  const [save, setSave] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => {
      operation.current++;
      bitmapRef.current?.close();
      bitmapRef.current = null;
      element?.close();
    };
  }, []);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const ctx = element.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, 256, 256);
    if (!bitmap) return;
    ctx.save();
    ctx.beginPath();
    if (shape === "circle") ctx.arc(128, 128, 124, 0, Math.PI * 2);
    else ctx.roundRect(4, 4, 248, 248, shape === "square" ? 0 : 32);
    ctx.clip();
    const side = Math.min(bitmap.width, bitmap.height) / zoom;
    const sx = ((bitmap.width - side) * x) / 100;
    const sy = ((bitmap.height - side) * y) / 100;
    ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, 256, 256);
    ctx.restore();
    if (caption.trim()) {
      ctx.font = "bold 25px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.lineJoin = "round";
      ctx.lineWidth = 5;
      ctx.strokeStyle = "#111111";
      ctx.fillStyle = "#ffffff";
      ctx.strokeText(caption.trim(), 128, 225, 226);
      ctx.fillText(caption.trim(), 128, 225, 226);
    }
  }, [bitmap, zoom, x, y, caption, shape]);

  async function chooseFile(file?: File) {
    if (!file) return;
    const ticket = ++operation.current;
    setError("");
    setLoading(false);
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      file.size > 8 * 1024 * 1024
    ) {
      setError("Choose a JPG, PNG or WebP image under 8 MB.");
      return;
    }
    setLoading(true);
    try {
      const next = await createImageBitmap(file);
      if (ticket !== operation.current) {
        next.close();
        return;
      }
      if (
        next.width > 4096 ||
        next.height > 4096 ||
        !next.width ||
        !next.height
      ) {
        next.close();
        throw new Error("Choose an image no larger than 4096 × 4096 pixels.");
      }
      bitmapRef.current?.close();
      bitmapRef.current = next;
      setBitmap(next);
      setZoom(1);
      setX(50);
      setY(50);
    } catch (failure) {
      if (ticket === operation.current)
        setError(
          failure instanceof Error
            ? failure.message
            : "Could not open that photo.",
        );
    } finally {
      if (ticket === operation.current) setLoading(false);
    }
  }

  function finish() {
    if (!bitmap || !canvas.current || busy || loading) return;
    setBusy(true);
    setError("");
    try {
      const output = document.createElement("canvas");
      for (const size of [160, 128, 96]) {
        output.width = size;
        output.height = size;
        const ctx = output.getContext("2d");
        if (!ctx) throw new Error("This browser cannot create stickers.");
        ctx.drawImage(canvas.current, 0, 0, size, size);
        for (const quality of [0.82, 0.65, 0.45, 0.25]) {
          const dataUrl = output.toDataURL("image/webp", quality);
          if (validStickerImage(dataUrl)) {
            onUse(
              {
                dataUrl,
                label: label.trim() || caption.trim() || "Custom sticker",
              },
              save,
            );
            return;
          }
        }
      }
      throw new Error(
        "This photo is too detailed for a small sticker. Crop closer or try a simpler image.",
      );
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Could not save the sticker. Try turning off Save on this browser.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby="sticker-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className={styles.heading}>
        <h2 id="sticker-title">Create a sticker</h2>
        <button
          type="button"
          className={styles.icon}
          aria-label="Close sticker creator"
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </div>
      <p className={styles.hint}>
        Crop a photo and add your own words or emojis.
      </p>
      <label className={styles.file}>
        Choose a photo
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(event) => {
            void chooseFile(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
      </label>
      <div className={styles.preview}>
        <canvas
          ref={canvas}
          width={256}
          height={256}
          aria-label="Sticker preview"
        />
        {!bitmap && (
          <span>{loading ? "Opening photo…" : "Your sticker preview"}</span>
        )}
      </div>
      <div className={styles.controls}>
        <label>
          Shape
          <select
            value={shape}
            onChange={(event) => setShape(event.target.value)}
          >
            <option value="rounded">Rounded</option>
            <option value="circle">Circle</option>
            <option value="square">Square</option>
          </select>
        </label>
        <label>
          Zoom
          <input
            type="range"
            min="1"
            max="3"
            step="0.05"
            value={zoom}
            onChange={(event) => setZoom(Number(event.target.value))}
          />
        </label>
        <label>
          Horizontal crop
          <input
            type="range"
            min="0"
            max="100"
            value={x}
            onChange={(event) => setX(Number(event.target.value))}
          />
        </label>
        <label>
          Vertical crop
          <input
            type="range"
            min="0"
            max="100"
            value={y}
            onChange={(event) => setY(Number(event.target.value))}
          />
        </label>
        <label>
          Text or emojis
          <input
            value={caption}
            maxLength={32}
            placeholder="Good vibes ✨"
            onChange={(event) => setCaption(event.target.value)}
          />
        </label>
        <div
          className={styles.overlayEmojis}
          aria-label="Add an emoji to sticker"
        >
          {["😂", "❤️", "🔥", "✨", "🥰", "👍", "🙏", "🎉"].map((emoji) => (
            <button
              key={emoji}
              type="button"
              aria-label={`Add ${emoji} to sticker`}
              onClick={() =>
                setCaption((value) =>
                  value.length + emoji.length <= 32 ? value + emoji : value,
                )
              }
            >
              {emoji}
            </button>
          ))}
        </div>
        <label>
          Sticker description
          <input
            value={label}
            maxLength={80}
            placeholder="Describe your sticker"
            onChange={(event) => setLabel(event.target.value)}
          />
        </label>
      </div>
      <label className={styles.checkbox}>
        <input
          type="checkbox"
          checked={save}
          onChange={(event) => setSave(event.target.checked)}
        />{" "}
        Save to My stickers on this browser
      </label>
      <p className={styles.hint}>
        Saved stickers stay on this device. Only sending a sticker shares it
        with your conversation.
      </p>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      <button
        type="button"
        className={styles.primary}
        disabled={!bitmap || busy || loading}
        onClick={finish}
      >
        {busy ? "Preparing…" : save ? "Save & use sticker" : "Use sticker"}
      </button>
    </dialog>
  );
}
