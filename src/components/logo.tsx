import { cn } from "@/lib/utils";

/** Stack-of-layers mark. Same artwork as src/app/icon.svg. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden className={cn("size-8", className)}>
      <rect width="64" height="64" rx="15" fill="#1b2124" />
      <path d="M32 12 54 23 32 34 10 23Z" fill="#f2672a" stroke="#f2672a" strokeWidth="3" strokeLinejoin="round" />
      <path d="M10 32 32 43 54 32" fill="none" stroke="#f2672a" strokeOpacity=".7" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M10 41 32 52 54 41" fill="none" stroke="#f2672a" strokeOpacity=".4" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
