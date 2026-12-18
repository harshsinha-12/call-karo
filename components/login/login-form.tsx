"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api, ApiError } from "@/lib/ui/api";
import { safeNext } from "@/lib/ui/redirect";

export function LoginForm() {
  const params = useSearchParams();
  const [passcode, setPasscode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; limited: boolean } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!passcode) { setError({ message: "Enter the passcode.", limited: false }); return; }
    setBusy(true);
    setError(null);
    try {
      const res = await api.login(passcode);
      if (!res.authenticated) throw new ApiError(401, "dashboard_unauthorized", "Invalid passcode.");
      window.location.href = safeNext(params.get("next"), window.location.origin);
    } catch (err) {
      const e = err instanceof ApiError ? err : null;
      setError({
        message: e?.code === "login_rate_limited" ? "Too many attempts. Wait a few minutes and try again."
          : e?.status === 401 ? "That passcode is not right."
          : e?.code === "dashboard_unconfigured" ? "The dashboard passcode is not configured on this server."
          : e?.message ?? "Could not sign in.",
        limited: e?.code === "login_rate_limited",
      });
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-bg px-4 py-12">
      <Link href="/" className="mb-8 flex items-center gap-2.5" aria-label="Screener home">
        <span className="size-6 rounded-lg bg-accent" aria-hidden />
        <span className="t-body-m" style={{ fontWeight: 600 }}>Screener</span>
      </Link>
      <Card className="w-full max-w-[400px] p-8 shadow-[0_24px_60px_-32px_rgba(20,20,20,0.18)]">
        <h1 className="t-display-m">Sign in</h1>
        <p className="t-body mt-1.5 text-ink-2">Enter the dashboard passcode to continue.</p>
        <form onSubmit={submit} noValidate className="mt-6">
          <label htmlFor="passcode" className="t-small-m mb-1.5 block text-ink-2">Passcode</label>
          <input id="passcode" type="password" autoComplete="current-password" autoFocus value={passcode}
            onChange={(e) => setPasscode(e.target.value)} aria-invalid={!!error} aria-describedby={error ? "login-error" : undefined}
            className={`t-body h-10 w-full rounded-lg border bg-surface px-3 focus:border-ink focus:outline-none ${error ? "border-bad" : "border-line-strong"}`} />
          {error && (
            <p id="login-error" role="alert" className={`t-small mt-2 rounded-lg px-3 py-2 ${error.limited ? "bg-warn-soft text-warn" : "bg-bad-soft text-bad"}`}>{error.message}</p>
          )}
          <Button type="submit" variant="primary" loading={busy} className="mt-5 w-full">Sign in</Button>
        </form>
      </Card>
      <p className="t-small mt-6 text-ink-3">
        <Link href="/" className="hover:text-ink">Back to home</Link>
      </p>
    </main>
  );
}
