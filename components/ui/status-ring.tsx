import type { ReactNode } from "react";

type Props = {
  count: number;
  children: ReactNode;
};

export default function StatusRing({ count, children }: Props) {
  const segments = Math.max(0, Math.floor(count));
  const portion = segments > 0 ? 100 / segments : 100;
  const gap = segments > 1 ? Math.min(1.5, portion * 0.25) : 0;

  return (
    <span className="relative inline-flex shrink-0 items-center justify-center p-[5px]">
      {children}

      {segments > 0 && (
        <svg
          viewBox="0 0 100 100"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 size-full text-emerald-500"
        >
          <circle
            cx="50"
            cy="50"
            r="47"
            fill="none"
            stroke="currentColor"
            strokeWidth="4"
            pathLength="100"
            strokeDasharray={
              segments === 1 ? undefined : `${portion - gap} ${gap}`
            }
            transform="rotate(-90 50 50)"
          />
        </svg>
      )}
    </span>
  );
}
