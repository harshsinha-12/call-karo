"use client";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { cn } from "./cn";

type ToastKind = "success" | "error" | "info";
type Item = { id: number; kind: ToastKind; message: string };
const Ctx = createContext<(kind: ToastKind, message: string) => void>(() => {});
export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Item[]>([]);
  const push = useCallback((kind: ToastKind, message: string) => {
    const id = Date.now() + Math.random();
    setItems((s) => [...s.slice(-3), { id, kind, message }]);
    setTimeout(() => setItems((s) => s.filter((i) => i.id !== id)), kind === "error" ? 7000 : 4000);
  }, []);
  const api = useMemo(() => push, [push]);
  return (
    <Ctx.Provider value={api}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed bottom-6 right-6 z-[100] flex w-[360px] max-w-[calc(100vw-32px)] flex-col gap-2">
        {items.map((i) => (
          <div key={i.id} role={i.kind === "error" ? "alert" : "status"}
            className="t-body pointer-events-auto flex items-start gap-2.5 rounded-xl border border-line bg-surface px-3.5 py-3 shadow-[0_8px_24px_-8px_rgba(20,20,20,0.18)] animate-[ck-pop_0.18s_ease-out]">
            <span className={cn("mt-[7px] size-1.5 shrink-0 rounded-full", i.kind === "success" ? "bg-good" : i.kind === "error" ? "bg-bad" : "bg-ink-3")} />
            <span>{i.message}</span>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
