"use client";
import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { api } from "@/lib/ui/api";
import { saveEnrichment } from "@/lib/ui/settings";
import { limitsCopy } from "@/lib/ui/test-call";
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
    { label: "Live calls", note: "Allow calls to real applicants", on: flags?.liveCalls },
    { label: "Demo mode", note: "Fake data, simulated calls", on: flags?.demo },
  ];

  return (
    <div className="max-w-[760px]">
      <h1 className="t-display-m">Agent settings</h1>
      <p className="t-body mt-1 text-ink-2">Applicant enrichment can be switched here. The rest is set with environment variables on the server.</p>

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

      <EnrichmentCard />

      <Card className="mt-5 p-6">
        <CardLabel>Test calls</CardLabel>
        <div className="mt-3 flex items-center justify-between">
          <div className="t-body-m">Default test phone</div>
          <div className="t-mono">{settings ? settings.testPhoneMasked ?? "Not set" : "..."}</div>
        </div>
        <p className="t-small mt-3 text-ink-3">
          Anyone can enter their own number in the test dialog. {settings ? limitsCopy(settings.testCallCountryCodes) : ""}
        </p>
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

function EnrichmentCard() {
  const { settings, applySettings, refresh } = useData();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const available = settings?.enrichmentAvailable === true;
  const on = !!settings?.flags.enrichment;

  async function change(next: boolean) {
    if (!settings || saving) return;
    setSaving(true);
    setError(null);
    const failure = await saveEnrichment(settings, next, api.updateSettings, applySettings);
    // Priority scores and the Check profile button depend on this flag, so reload the lists too.
    if (!failure) await refresh();
    setError(failure);
    setSaving(false);
  }

  return (
    <Card className="mt-5 p-6">
      <CardLabel>Enrichment</CardLabel>
      <div className="mt-3 flex items-center justify-between gap-4">
        <div>
          <div id="enrichment-label" className="t-body-m">Applicant enrichment (GitHub and LinkedIn via Monid)</div>
          <div id="enrichment-note" className="t-small text-ink-3">Priority score from public profiles.</div>
        </div>
        {settings ? (
          <Toggle checked={on} label="Applicant enrichment" onChange={change} disabled={!available || saving} describedBy="enrichment-note enrichment-help" />
        ) : <Skeleton className="h-5 w-9 rounded-full" />}
      </div>
      <p id="enrichment-help" className="t-small mt-3 min-h-4 text-ink-3">
        {settings && !available
          ? (settings.flags.demo ? "Not available in demo mode." : "Not available: no Monid API key is set on the server.")
          : "Each lookup costs money and is capped per day."}
      </p>
      {error && <p role="alert" className="t-small mt-2 text-bad">{error}</p>}
    </Card>
  );
}
