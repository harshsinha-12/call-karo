"use client";
import Link from "next/link";
import { useData } from "./data-provider";

export function ModeBanner() {
  const { settings } = useData();
  if (!settings) return <div className="mb-6 h-9" aria-hidden />;
  const { flags, testPhoneMasked } = settings;
  const text = flags.demo
    ? "Demo mode is on. Calls are simulated with made-up applicant details."
    : `CallKaro compliance is pending, so calls connect only to ${testPhoneMasked ? `the number ${testPhoneMasked}` : "the verified test number"}. To receive a call on your own number, first verify it with an OTP on CallKaro for this agent.`;
  return (
    <div role="status" className="t-small mb-6 flex items-center gap-2.5 rounded-lg bg-accent-soft px-4 py-2.5 text-ink">
      <span className="size-1.5 shrink-0 rounded-full bg-accent" aria-hidden />
      <span className="flex-1">{text}</span>
      {!flags.liveCalls && (
        <Link href="/dashboard/settings" className="t-small-m text-accent hover:underline">Live calls off</Link>
      )}
    </div>
  );
}
