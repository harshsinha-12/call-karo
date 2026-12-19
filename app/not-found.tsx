import Link from "next/link";
import { Logo } from "@/components/logo";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-bg px-4 py-12 text-center">
      <Link href="/" className="mb-10" aria-label="Screener home"><Logo /></Link>
      <p className="t-label text-accent">404</p>
      <h1 className="t-display-m mt-3">Page not found</h1>
      <p className="t-body mt-2 text-ink-2">The link may be old or mistyped.</p>
      <div className="mt-7 flex flex-wrap justify-center gap-3">
        <Link href="/" className="t-body-m rounded-lg border border-primary bg-primary px-[18px] py-2.5 text-on-primary hover:bg-[#2a2a2a]">Back to home</Link>
        <Link href="/dashboard" className="t-body-m rounded-lg border border-line-strong bg-surface px-[18px] py-2.5 hover:bg-sunken">Open dashboard</Link>
      </div>
    </main>
  );
}
