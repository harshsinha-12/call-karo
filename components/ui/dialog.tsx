"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "./cn";

/** Modal built on the native <dialog>: focus trap, Esc and inert background come from the platform. */
export function Dialog({ open, onClose, title, description, children, width = 520, dismissible = true }: {
  open: boolean; onClose: () => void; title: string; description?: ReactNode; children: ReactNode;
  width?: number; dismissible?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog ref={ref} aria-labelledby="dialog-title"
      onCancel={(e) => { e.preventDefault(); if (dismissible) onClose(); }}
      onClose={() => open && onClose()}
      onMouseDown={(e) => { if (dismissible && e.target === ref.current) onClose(); }}
      style={{ width }}
      className={cn("m-auto max-h-[calc(100vh-48px)] max-w-[calc(100vw-32px)] overflow-y-auto rounded-2xl border-0 bg-surface p-0 text-ink",
        "shadow-[0_24px_60px_-12px_rgba(20,20,20,0.28),0_0_0_1px_rgba(20,20,20,0.04)] backdrop:bg-[rgba(20,20,20,0.42)] backdrop:backdrop-blur-[1px]",
        "open:animate-[ck-pop_0.16s_ease-out]")}>
      {open && (
        <div className="p-[25px]">
          <h2 id="dialog-title" className="t-display-m">{title}</h2>
          {description && <p className="t-body mt-2 text-ink-2">{description}</p>}
          <div className="mt-5">{children}</div>
        </div>
      )}
    </dialog>
  );
}
