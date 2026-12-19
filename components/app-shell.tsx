"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Phone, SlidersHorizontal, Users } from "lucide-react";
import { SocialLinks } from "./social-links";
import { LogoMark, Wordmark } from "./logo";
import { LogOut } from "lucide-react";
import { useToast } from "./ui/toast";
import { api } from "@/lib/ui/api";
import { liveCall } from "@/lib/ui/candidates";
import { useData } from "./data-provider";
import { Avatar } from "./ui/avatar";
import { cn } from "./ui/cn";

const nav = [
  { href: "/dashboard", label: "Candidates", icon: Users },
  { href: "/dashboard/calls", label: "Calls", icon: Phone },
  { href: "/dashboard/settings", label: "Agent settings", icon: SlidersHorizontal },
];

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { candidates } = useData();
  const toast = useToast();
  const counts: Record<string, number | undefined> = {
    "/dashboard": candidates?.length,
    "/dashboard/calls": candidates?.filter((c) => liveCall(c)).length,
  };
  async function signOut() {
    try {
      await api.logout();
    } catch {
      // The cookie may still be valid, so stay here and let the user retry.
      toast("error", "Could not sign out. Try again.");
      return;
    }
    window.location.assign(new URL("/", window.location.origin));
  }
  const active = (href: string) => (href === "/dashboard" ? path === "/dashboard" || path.startsWith("/dashboard/candidates") : path.startsWith(href));

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip lg:pl-60">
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
            <div className="min-w-0 flex-1">
              <div className="t-small-m text-ink">HR team</div>
              <div className="t-small text-ink-3">HireRight Tech</div>
            </div>
            <button type="button" onClick={signOut} aria-label="Sign out" title="Sign out"
              className="flex size-8 cursor-pointer items-center justify-center rounded-lg text-ink-3 transition-colors hover:bg-sunken hover:text-ink">
              <LogOut className="size-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      </aside>

      <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line bg-surface px-4 py-3 lg:hidden">
        <Brand compact />
        <nav aria-label="Main" className="order-last flex w-full gap-1 sm:order-none sm:w-auto">
          {nav.map(({ href, label }) => (
            <Link key={href} href={href} aria-current={active(href) ? "page" : undefined}
              className={cn("t-small-m rounded-md px-2.5 py-1.5", active(href) ? "bg-sunken text-ink" : "text-ink-2")}>
              {label.replace("Agent s", "S")}
            </Link>
          ))}
        </nav>
        <button type="button" onClick={signOut} className="t-small-m rounded-md px-2.5 py-1.5 text-ink-2">Sign out</button>
      </header>

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 pb-12 pt-6 sm:px-8 xl:px-12 lg:pt-8">
        {children}
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-4 sm:px-8 xl:px-12">
          <p className="t-small text-ink-3">Screener for HireRight Tech&nbsp; <span aria-hidden>·</span>&nbsp; Built by Harsh Sinha</p>
          <SocialLinks size="sm" repoLabel="Source" />
        </div>
      </footer>
    </div>
  );
}

function Brand({ compact }: { compact?: boolean }) {
  return (
    <Link href="/dashboard" className={cn("flex items-center gap-3", compact ? "" : "px-6 pb-5 pt-6")}>
      <LogoMark />
      <span>
        <span className="flex h-[18px] items-center text-ink"><Wordmark /></span>
        {!compact && <span className="t-small block text-ink-3">for HireRight Tech</span>}
      </span>
    </Link>
  );
}
