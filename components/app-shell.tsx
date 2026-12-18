"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Phone, SlidersHorizontal, Users } from "lucide-react";
import { useData } from "./data-provider";
import { ModeBanner } from "./mode-banner";
import { Avatar } from "./ui/avatar";
import { cn } from "./ui/cn";

const nav = [
  { href: "/", label: "Candidates", icon: Users },
  { href: "/calls", label: "Calls", icon: Phone },
  { href: "/settings", label: "Agent settings", icon: SlidersHorizontal },
];

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { candidates } = useData();
  if (path === "/login") return <>{children}</>;
  const counts: Record<string, number | undefined> = {
    "/": candidates?.length,
    "/calls": candidates?.filter((c) => c.latestCall).length,
  };
  const active = (href: string) => (href === "/" ? path === "/" || path.startsWith("/candidates") : path.startsWith(href));

  return (
    <div className="min-h-screen lg:pl-60">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-line bg-surface lg:flex">
        <Brand />
        <nav aria-label="Main" className="flex flex-col gap-0.5 px-4 pt-1">
          {nav.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} aria-current={active(href) ? "page" : undefined}
              className={cn("t-body-m flex h-9 items-center gap-2.5 rounded-lg px-2.5 transition-colors",
                active(href) ? "bg-sunken text-ink" : "text-ink-2 hover:bg-sunken/60 hover:text-ink")}>
              <Icon className="size-4" strokeWidth={1.75} />
              <span className="flex-1">{label}</span>
              {counts[href] != null && <span className="t-small text-ink-3">{counts[href]}</span>}
            </Link>
          ))}
        </nav>
        <div className="mt-auto border-t border-line px-4 py-4">
          <div className="flex items-center gap-3 px-1">
            <Avatar name="HR team" size={36} />
            <div>
              <div className="t-small-m text-ink">HR team</div>
              <div className="t-small text-ink-3">HireRight Tech</div>
            </div>
          </div>
        </div>
      </aside>

      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-surface px-4 py-3 lg:hidden">
        <Brand compact />
        <nav aria-label="Main" className="flex gap-1">
          {nav.map(({ href, label }) => (
            <Link key={href} href={href} aria-current={active(href) ? "page" : undefined}
              className={cn("t-small-m rounded-md px-2.5 py-1.5", active(href) ? "bg-sunken text-ink" : "text-ink-2")}>
              {label.replace("Agent s", "S")}
            </Link>
          ))}
        </nav>
      </header>

      <main className="mx-auto w-full max-w-[1440px] px-4 pb-12 pt-6 sm:px-8 lg:px-12 lg:pt-8">
        <ModeBanner />
        {children}
      </main>
    </div>
  );
}

function Brand({ compact }: { compact?: boolean }) {
  return (
    <Link href="/" className={cn("flex items-center gap-3", compact ? "" : "px-6 pb-5 pt-6")}>
      <span className="size-6 rounded-lg bg-accent" aria-hidden />
      <span>
        <span className="t-body-m block leading-[18px]" style={{ fontWeight: 600 }}>Screener</span>
        {!compact && <span className="t-small block text-ink-3">for HireRight Tech</span>}
      </span>
    </Link>
  );
}
