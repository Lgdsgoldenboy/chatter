import type { ReactNode } from "react";

type Props = { count: number; seen?: boolean[]; children: ReactNode };

export default function StatusRing({ count, seen, children }: Props) {
  const segments = Math.min(50, Math.max(0, Math.floor(count)));
  const portion = segments ? 100 / segments : 100;
  const gap = segments > 1 ? Math.min(1.5, portion * 0.25) : 0;
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center p-[5px]">
      {children}
      {segments > 0 && (
        <svg
          viewBox="0 0 100 100"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 size-full"
        >
          {Array.from({ length: segments }, (_, index) => (
            <circle
              key={index}
              cx="50"
              cy="50"
              r="47"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              pathLength="100"
              className={
                seen?.[index] ? "text-muted opacity-40" : "text-emerald-500"
              }
              strokeDasharray={`${portion - gap} ${100 - portion + gap}`}
              transform={`rotate(${-90 + (index * 360) / segments} 50 50)`}
            />
          ))}
        </svg>
      )}
    </span>
  );
}
