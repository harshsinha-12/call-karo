"use client";
import { useMemo, useState } from "react";
import type { Candidate } from "@/lib/contract";
import { api, ApiError } from "@/lib/ui/api";
import { isToCall } from "@/lib/ui/candidates";
import { sub } from "@/lib/ui/format";
import { useData } from "@/components/data-provider";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Dialog } from "@/components/ui/dialog";
import { SegmentedControl } from "@/components/ui/segmented";
import { Checkbox } from "@/components/ui/toggle";
import { useToast } from "@/components/ui/toast";

type Result = { state: "queued" } | { state: "failed"; message: string };

export function CallTopDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Call top 3" description="Places one call per applicant, highest priority first.">
      <Body onClose={onClose} />
    </Dialog>
  );
}

function Body({ onClose }: { onClose: () => void }) {
  const { candidates, settings, refresh } = useData();
  const toast = useToast();
  const [mode, setMode] = useState<"test" | "live">("test");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<Record<string, Result>>({});
  const live = mode === "live";
  const liveAllowed = settings?.flags.liveCalls ?? false;

  const top: Candidate[] = useMemo(() => (candidates ?? []).filter(isToCall)
    .sort((a, b) => (b.priority?.score ?? -1) - (a.priority?.score ?? -1) || Date.parse(a.created_at) - Date.parse(b.created_at))
    .slice(0, 3), [candidates]);
  const done = Object.keys(results).length === top.length && top.length > 0;

  async function run() {
    setBusy(true);
    for (const c of top) {
      try {
        await api.placeCall(c.id, live ? { mode, confirm: true } : { mode });
        setResults((r) => ({ ...r, [c.id]: { state: "queued" } }));
      } catch (e) {
        setResults((r) => ({ ...r, [c.id]: { state: "failed", message: e instanceof ApiError ? e.message : "Failed." } }));
      }
    }
    setBusy(false);
    await refresh();
    toast("info", "Calls placed. Reports appear as calls end.");
  }

  if (!top.length) return <p className="t-body text-ink-3">Nobody is waiting for a call.</p>;
  return (
    <div>
      <SegmentedControl label="Call mode" value={mode} onChange={(m) => { setMode(m); setConfirm(false); }}
        options={[{ value: "test", label: "Test calls" }, { value: "live", label: "Live calls", disabled: !liveAllowed }]} />
      <p className="t-small mt-2 text-ink-3">
        {live ? "These are real calls to real people." : settings?.testPhoneMasked ? `All three ring ${settings.testPhoneMasked}.` : "Simulated in demo mode."}
      </p>
      <ul className="mt-4 overflow-hidden rounded-xl border border-line">
        {top.map((c) => {
          const r = results[c.id];
          return (
            <li key={c.id} className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-0">
              <Avatar name={c.name} size={32} />
              <div className="min-w-0 flex-1">
                <div className="t-body-m truncate">{c.name}</div>
                <div className="t-small truncate text-ink-3">{sub(c) || "No details on file"}</div>
              </div>
              {r?.state === "queued" && <Chip tone="good">Placed</Chip>}
              {r?.state === "failed" && <span className="t-small max-w-[180px] text-right text-bad">{r.message}</span>}
              {!r && busy && <Chip tone="warn">Waiting</Chip>}
            </li>
          );
        })}
      </ul>
      {live && !done && (
        <div className="mt-4">
          <Checkbox id="confirm-top" checked={confirm} onChange={setConfirm}>
            I confirm these applicants applied for this role and expect a call from HireRight Tech.
          </Checkbox>
        </div>
      )}
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>{done ? "Close" : "Cancel"}</Button>
        {!done && (
          <Button variant="primary" onClick={run} loading={busy} disabled={live && !confirm}>
            {live ? `Place ${top.length} live calls` : `Place ${top.length} test calls`}
          </Button>
        )}
      </div>
    </div>
  );
}
