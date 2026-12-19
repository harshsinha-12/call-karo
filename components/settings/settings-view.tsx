"use client";
import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { useData } from "@/components/data-provider";
import { Card, CardLabel } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { Skeleton } from "@/components/ui/skeleton";
import { Toggle } from "@/components/ui/toggle";

export function SettingsView() {
  const { settings } = useData();
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setOrigin(window.location.origin), []);
  const webhook = `${origin || "https://<your-deployment>"}/api/webhooks/callkaro`;

  async function copy() {
    try { await navigator.clipboard.writeText(webhook); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* clipboard blocked */ }
  }

  const flags = settings?.flags;
  const items: { label: string; note: string; on: boolean | undefined }[] = [
    { label: "Judge", note: "Second opinion on every interview", on: flags?.judge },
    { label: "Enrichment", note: "Priority score from public profiles", on: flags?.enrichment },
    { label: "Live calls", note: "Allow calls to real applicants", on: flags?.liveCalls },
    { label: "Demo mode", note: "Fake data, simulated calls", on: flags?.demo },
  ];

  return (
    <div className="max-w-[760px]">
      <h1 className="t-display-m">Agent settings</h1>
      <p className="t-body mt-1 text-ink-2">Read only. These are set with environment variables on the server.</p>

      <Card className="mt-6 p-6">
        <CardLabel>Agent</CardLabel>
        <div className="mt-3 flex items-center justify-between">
          <div>
            <div className="t-heading">HireRight SDE Screener</div>
            <div className="t-small text-ink-3">First-round SDE screening in Hindi and English</div>
          </div>
          <Chip tone="good">Active</Chip>
        </div>
      </Card>

      <Card className="mt-5 p-6">
        <CardLabel>Features</CardLabel>
        <ul className="mt-2">
          {items.map((i) => (
            <li key={i.label} className="flex items-center justify-between gap-4 border-b border-line py-3.5 last:border-0 last:pb-0">
              <div><div className="t-body-m">{i.label}</div><div className="t-small text-ink-3">{i.note}</div></div>
              {settings ? <Toggle checked={!!i.on} label={i.label} /> : <Skeleton className="h-5 w-9 rounded-full" />}
            </li>
          ))}
        </ul>
      </Card>

      <Card className="mt-5 p-6">
        <CardLabel>Test calls</CardLabel>
        <div className="mt-3 flex items-center justify-between">
          <div className="t-body-m">Test phone</div>
          <div className="t-mono">{settings ? settings.testPhoneMasked ?? "Not set" : "..."}</div>
        </div>
      </Card>

      <Card className="mt-5 p-6">
        <CardLabel>Webhook</CardLabel>
        <p className="t-small mt-3 text-ink-3">Add this URL to the agent for the call_ended event.</p>
        <div className="mt-2 flex items-center gap-2">
          <code className="t-mono flex-1 truncate rounded-lg border border-line bg-sunken px-3 py-2">{webhook}</code>
          <button type="button" onClick={copy} aria-label="Copy webhook URL"
            className="t-body-m flex h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 hover:bg-sunken">
            {copied ? <Check className="size-3.5 text-good" /> : <Copy className="size-3.5" />}{copied ? "Copied" : "Copy"}
          </button>
        </div>
        <p className="t-small mt-3 text-ink-3">Send the secret in the X-CallKaro-Webhook-Secret header. The secret is never shown here.</p>
      </Card>
    </div>
  );
}
