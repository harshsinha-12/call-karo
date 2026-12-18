import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "./cn";

type Variant = "primary" | "secondary" | "ghost";
const variants: Record<Variant, string> = {
  primary: "bg-primary text-on-primary border border-primary hover:bg-[#2a2a2a] disabled:hover:bg-primary",
  secondary: "bg-surface text-ink border border-line-strong hover:bg-sunken disabled:hover:bg-surface",
  ghost: "bg-transparent text-ink-2 border border-transparent hover:text-ink hover:bg-sunken",
};

export function Button({
  variant = "secondary", loading, className, children, disabled, type = "button", ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; loading?: boolean; children: ReactNode }) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        "t-body-m inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg px-[18px] py-2.5 transition-colors",
        "cursor-pointer disabled:cursor-not-allowed disabled:opacity-45",
        variants[variant], className,
      )}
      {...rest}
    >
      {loading && <Spinner />}
      {children}
    </button>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <svg className={cn("size-3.5 animate-spin", className)} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
