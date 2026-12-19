"use client";
import Link from "next/link";
import { useData } from "./data-provider";

export function ModeBanner() {
  const { settings } = useData();
  if (!settings) return <div className="mb-6 h-9" aria-hidden />;
  const { flags, testPhoneMasked } = settings;
  if (flags.liveCalls && !flags.demo) return null;
  const text = flags.demo
    ? "Demo mode is on. Calls are simulated with made-up applicant details."
    : `Test mode is on. Test calls ring ${testPhoneMasked ?? "the team test phone"}, never an applicant. The selected applicant's real details go to the agent as call metadata.`;
  return (
    <div role="status" className="t-small mb-6 flex items-center gap-2.5 rounded-lg bg-accent-soft px-4 py-2.5 text-ink">
      <span className="size-1.5 shrink-0 rounded-full bg-accent" aria-hidden />
      <span className="flex-1">{text}</span>
      <Link href="/dashboard/settings" className="t-small-m text-accent hover:underline">
        {flags.liveCalls ? "Switch to live" : "Live calls off"}
      </Link>
    </div>
  );
}
