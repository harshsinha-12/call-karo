import type { HTMLAttributes } from "react";
import { cn } from "./cn";

export function Card({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-xl border border-line bg-surface", className)} {...rest} />;
}

export function CardLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("t-label text-ink-3", className)}>{children}</div>;
}
