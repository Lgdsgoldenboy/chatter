"use client";

import { useSyncExternalStore } from "react";
import { useTheme } from "next-themes";
import { Monitor, Moon, Sun } from "lucide-react";

const options = [
  { value: "system", label: "System", icon: Monitor },
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
] as const;

function subscribe() {
  return () => {};
}

function getClientSnapshot() {
  return true;
}

function getServerSnapshot() {
  return false;
}

export default function ThemeSelector({
  compact = false,
}: {
  compact?: boolean;
}) {
  const { theme, setTheme } = useTheme();

  const mounted = useSyncExternalStore(
    subscribe,
    getClientSnapshot,
    getServerSnapshot,
  );

  return (
    <fieldset className="min-w-0">
      <legend className="mb-3 text-sm font-semibold">Appearance</legend>

      <div
        className="grid grid-cols-3 gap-1 rounded-lg
        border border-border bg-surface p-1"
      >
        {options.map((option) => {
          const Icon = option.icon;
          const selected = mounted && theme === option.value;

          return (
            <button
              key={option.value}
              type="button"
              disabled={!mounted}
              aria-pressed={selected}
              onClick={() => setTheme(option.value)}
              className={`flex min-h-11 min-w-0 items-center
                justify-center gap-2 rounded-md px-2 py-3
                text-sm font-medium transition-colors
                disabled:opacity-50 ${
                  compact ? "flex-col" : "flex-col sm:flex-row"
                } ${
                  selected
                    ? "bg-primary text-primary-foreground"
                    : "text-muted hover:bg-surface-muted"
                }`}
            >
              <Icon size={17} aria-hidden="true" />
              {option.label}
            </button>
          );
        })}
      </div>

      {!compact && (
        <p className="mt-3 text-sm text-muted">
          System follows your device’s appearance. Changes save automatically in
          this browser.
        </p>
      )}
    </fieldset>
  );
}
