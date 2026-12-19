"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Candidate } from "@/lib/contract";
import { api, ApiError } from "@/lib/ui/api";
import { PHONE_CHANGED, runBatch, type BatchResult } from "@/lib/ui/batch";
import { batchSignature, isToCall } from "@/lib/ui/candidates";
import { sub } from "@/lib/ui/format";
import { testCallErrorMessage } from "@/lib/ui/test-call";
import { useData } from "@/components/data-provider";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Dialog } from "@/components/ui/dialog";
import { SegmentedControl } from "@/components/ui/segmented";
import { Checkbox } from "@/components/ui/toggle";
import { useToast } from "@/components/ui/toast";
import { TesterFields, useTesterForm } from "./tester-fields";

type Result = BatchResult;

export function CallTopDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [running, setRunning] = useState(false);
  // Dismissal is blocked while calls are going out, so nothing is sent after the user thinks they cancelled.
  return (
    <Dialog open={open} onClose={onClose} dismissible={!running} title="Call top 3" description="Places one call per applicant, highest priority first.">
      <Body onClose={onClose} onRunning={setRunning} />
    </Dialog>
  );
}

function Body({ onClose, onRunning }: { onClose: () => void; onRunning: (v: boolean) => void }) {
  const { candidates, settings, settingsFailed, retrySettings, refresh } = useData();
  const toast = useToast();
  const [mode, setMode] = useState<"test" | "live">("test");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<Record<string, Result>>({});
  const [batch, setBatch] = useState<Candidate[] | null>(null);
  const [stopped, setStopped] = useState<string | null>(null);
  // The applicants the live confirmation was given for. Fixed the moment the box is checked.
  const [frozen, setFrozen] = useState<Candidate[] | null>(null);
  const latest = useRef<Candidate[] | null>(null);
  useEffect(() => { latest.current = candidates; }, [candidates]);
  const cancelled = useRef(false);
  useEffect(() => { cancelled.current = false; return () => { cancelled.current = true; }; }, []);
  const live = mode === "live";
  const liveAllowed = settings?.flags.liveCalls ?? false;
  const form = useTesterForm(settings, { resume: false });

  const eligible: Candidate[] = useMemo(() => (candidates ?? []).filter(isToCall)
    .sort((a, b) => (b.priority?.score ?? -1) - (a.priority?.score ?? -1) || Date.parse(a.created_at) - Date.parse(b.created_at))
    .slice(0, 3), [candidates]);
  // Once started, the confirmed list is fixed until the dialog closes, even though refresh() reshuffles the candidates.
  const top = batch ?? frozen ?? eligible;
  const listChanged = !batch && !!frozen && batchSignature(frozen) !== batchSignature(eligible);
  const done = batch !== null && batch.every((c) => results[c.id]);

  async function run() {
    const fixed = live ? (frozen ?? []) : eligible;
    if (!fixed.length || (live && listChanged)) return;
    setBatch(fixed);
    setBusy(true);
    onRunning(true);
    // Test calls ring the number entered above and carry the tester's consent. Errors get the same specific copy as the single-call dialog.
    const place: typeof api.placeCall = async (id, body, key) => {
      if (live) return api.placeCall(id, body, key);
      try { return await api.placeCall(id, { ...body, ...form.payload() }, key); }
      catch (e) {
        if (e instanceof ApiError) throw Object.assign(new Error(testCallErrorMessage(e)), { code: e.code, status: e.status });
        throw e;
      }
    };
    const out = await runBatch(fixed, place, mode, () => cancelled.current,
      (id, r) => setResults((cur) => ({ ...cur, [id]: r })),
      // Right before each dial, the applicant must still match what was confirmed.
      (id) => {
        const seen = fixed.find((c) => c.id === id);
        const now = latest.current?.find((c) => c.id === id);
        return seen && now && seen.phone !== now.phone ? PHONE_CHANGED : null;
      });
    setBusy(false);
    onRunning(false);
    setConfirm(false);
    setFrozen(null);
    const phoneChanged = Object.values(out).some((r) => r.state === "failed" && r.code === "phone_changed");
    if (phoneChanged) setStopped(PHONE_CHANGED);
    await refresh();
    if (phoneChanged) toast("error", PHONE_CHANGED);
    else toast("info", "Calls placed. Reports appear as calls end.");
  }

  // Start over with a fresh list and a fresh confirmation.
  function reset() {
    setBatch(null);
    setResults({});
    setStopped(null);
    setConfirm(false);
    setFrozen(null);
  }

  if (!top.length) return <p className="t-body text-ink-3">Nobody is waiting for a call.</p>;
  return (
    <div>
      <SegmentedControl label="Call mode" value={mode} onChange={(m) => { if (!busy && !batch) { setMode(m); setConfirm(false); setFrozen(null); } }}
        options={[{ value: "test", label: "Test calls" }, { value: "live", label: "Live calls", disabled: !liveAllowed }]} />
      {live ? <p className="t-small mt-2 text-ink-3">These are real calls to real people.</p> : (
        <div className="mt-4">
          <TesterFields form={form} settings={settings} showName={false} showResume={false} idPrefix="top" disabled={busy || !!batch} />
          <p className="t-small mt-2 text-ink-3">
            {settings?.flags.demo ? "Simulated in demo mode. " : ""}Applicant details are not sent. Placing {top.length} test {top.length === 1 ? "call" : "calls"} uses {top.length} of the daily test calls for this number.
          </p>
        </div>
      )}
      {!settings && <p className="t-small mt-2 text-ink-3">{settingsFailed ? "Could not load settings. Calls stay disabled." : "Checking settings."}</p>}
      {settingsFailed && <button type="button" onClick={retrySettings} className="t-small-m mt-2 cursor-pointer text-ink underline">Retry loading settings</button>}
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
              {!r && stopped && !busy && <Chip>Not called</Chip>}
            </li>
          );
        })}
      </ul>
      {stopped && <p role="alert" className="t-small mt-3 rounded-lg bg-bad-soft px-3.5 py-2.5 text-bad">{stopped} Remaining applicants were not called.</p>}
      {live && !done && !stopped && (
        <div className="mt-4">
          <Checkbox id="confirm-top" checked={confirm} onChange={(v) => { setConfirm(v); setFrozen(v ? eligible : null); }}>
            I confirm these applicants applied for this role and expect a call from HireRight Tech.
          </Checkbox>
          {listChanged && (
            <p role="alert" className="t-small mt-3 rounded-lg bg-warn-soft px-3.5 py-2.5 text-warn">
              The list changed since you confirmed.{" "}
              <button type="button" className="cursor-pointer underline" onClick={() => { setFrozen(null); setConfirm(false); }}>Show the new list and confirm again</button>
            </p>
          )}
        </div>
      )}
      <div className="mt-5 flex justify-end gap-2">
        {!busy && <Button variant="ghost" onClick={onClose}>{done || stopped ? "Close" : "Cancel"}</Button>}
        {stopped && <Button variant="primary" onClick={reset}>Review and retry</Button>}
        {!done && !stopped && (
          <Button variant="primary" onClick={run} loading={busy} disabled={(live && (!confirm || listChanged)) || (!live && !form.ready) || (live && !liveAllowed)}>
            {live ? `Place ${top.length} live calls` : `Place ${top.length} test calls`}
          </Button>
        )}
      </div>
    </div>
  );
}
