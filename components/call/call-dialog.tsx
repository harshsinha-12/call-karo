"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Phone } from "lucide-react";
import type { Candidate, CandidateDetail } from "@/lib/contract";
import { api, ApiError } from "@/lib/ui/api";
import { maskPhone } from "@/lib/ui/format";
import { resumeErrorMessage } from "@/lib/ui/resume";
import { testCallErrorMessage } from "@/lib/ui/test-call";
import { keepKeyAfter, newDialKey, PHONE_CHANGED } from "@/lib/ui/batch";
import { reusedFinishedCall, REUSED_MESSAGE } from "@/lib/ui/candidates";
import { useData } from "@/components/data-provider";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Dialog } from "@/components/ui/dialog";
import { SegmentedControl } from "@/components/ui/segmented";
import { Checkbox } from "@/components/ui/toggle";
import { useToast } from "@/components/ui/toast";
import { TesterFields, useTesterForm } from "./tester-fields";

type Person = Candidate | CandidateDetail;
type Props = { open: boolean; candidate: Person | null; onClose: () => void; onPlaced?: () => void; onRefresh?: () => void };

export function CallDialog({ open, candidate, onClose, onPlaced, onRefresh }: Props) {
  // While a call is being set up (profile, resume, dial) the dialog cannot be dismissed, so nothing is dialed after the user thinks they cancelled.
  const [placing, setPlacing] = useState(false);
  return (
    <Dialog open={open && !!candidate} onClose={onClose} dismissible={!placing} title={`Call ${candidate?.name ?? "applicant"}`}
      description="HireRight SDE Screener runs the first-round interview and reports back here.">
      {candidate && <CallBody candidate={candidate} onClose={onClose} onPlaced={onPlaced} onRefresh={onRefresh} onPlacing={setPlacing} />}
    </Dialog>
  );
}

type Phase = { kind: "form" } | { kind: "placing"; step?: "profile" | "resume" | "call" } | { kind: "placed"; reportId: string; callId: string; status: "pending" | "queued" | "ended" | "failed"; waited: boolean };
const POLL_MS = 3000;
const POLL_LIMIT_MS = 90_000;

function CallBody({ candidate: initial, onClose, onPlaced, onRefresh, onPlacing }: { candidate: Person; onClose: () => void; onPlaced?: () => void; onRefresh?: () => void; onPlacing: (v: boolean) => void }) {
  const { settings, settingsFailed, retrySettings, candidates, refresh } = useData();
  // Prefer the freshest copy so details shown here match what the server will use.
  const candidate: Person = candidates?.find((c) => c.id === initial.id) ?? initial;
  const dialKey = useRef<string | null>(null);
  const toast = useToast();
  const liveAllowed = (settings?.flags.liveCalls ?? false) && !candidate.self_test;
  const form = useTesterForm(settings);
  const [resumeError, setResumeError] = useState<string | null>(null);
  // A test profile is created once per destination and reused if the first attempt fails part way.
  const profile = useRef<{ key: string; id: string } | null>(null);
  const uploaded = useRef<File | null>(null);
  const [mode, setMode] = useState<"test" | "live">("test");
  // The confirmation is bound to the number shown when it was given. If the number changes, it no longer counts.
  const [confirmedPhone, setConfirmedPhone] = useState<string | null>(null);
  const confirm = confirmedPhone !== null && confirmedPhone === candidate.phone;
  const setConfirm = (v: boolean) => setConfirmedPhone(v ? candidate.phone : null);
  const [phase, setPhase] = useState<Phase>({ kind: "form" });
  const [error, setError] = useState<string | null>(null);
  const placed = useRef(onPlaced);
  useEffect(() => { placed.current = onPlaced; });

  const busy = phase.kind === "placing";
  useEffect(() => { onPlacing(busy); return () => onPlacing(false); }, [busy, onPlacing]);
  const cancelled = useRef(false);
  useEffect(() => { cancelled.current = false; return () => { cancelled.current = true; }; }, []);

  const live = mode === "live";
  const demo = settings?.flags.demo ?? false;

  async function place() {
    setPhase({ kind: "placing", step: live ? "call" : "profile" });
    setError(null);
    setResumeError(null);
    let reportId = candidate.id;
    try {
      if (!live) {
        // Test calls ring the number the tester typed, through a hidden test profile. The applicant is never involved.
        // A profile is only reused for the same destination within this dialog. A different number always gets a new profile,
        // so a resume is never attached to a profile whose destination no longer matches.
        const key = form.phone ?? "default";
        if (profile.current?.key === key) reportId = profile.current.id;
        else {
          const created = await api.createTestProfile({ ...(form.phone ? { phone: form.phone } : {}), ...(form.name.trim() ? { name: form.name.trim() } : {}) });
          profile.current = { key, id: created.candidateId };
          uploaded.current = null;
          reportId = created.candidateId;
        }
        if (cancelled.current) return;
        if (!form.resume && uploaded.current) {
          // The tester removed the file after an earlier attempt uploaded it. Take it off the profile before dialing.
          try { await api.deleteResume(reportId); uploaded.current = null; }
          catch (e) {
            setResumeError(e instanceof ApiError ? resumeErrorMessage(e.code, e.message) : "Could not remove the earlier resume.");
            setPhase({ kind: "form" });
            return;
          }
        }
        if (form.resume && uploaded.current !== form.resume) {
          setPhase({ kind: "placing", step: "resume" });
          try { await api.uploadResume(reportId, form.resume); uploaded.current = form.resume; }
          catch (e) {
            setResumeError(e instanceof ApiError ? resumeErrorMessage(e.code, e.message) : "Could not upload the resume.");
            setPhase({ kind: "form" });
            return;
          }
          setPhase({ kind: "placing", step: "call" });
        }
        if (cancelled.current) return;
      }
      dialKey.current ??= newDialKey();
      const res = await api.placeCall(reportId, live ? { mode, confirm: true } : { mode, ...form.payload() }, dialKey.current);
      dialKey.current = null;
      if (reusedFinishedCall(res.status)) {
        // The server returned an earlier finished call. Nothing new was dialed.
        placed.current?.();
        setError(REUSED_MESSAGE);
        toast("info", REUSED_MESSAGE);
        setPhase({ kind: "form" });
        return;
      }
      toast("success", live ? "Live call placed." : "Test call placed.");
      placed.current?.();
      setPhase({ kind: "placed", reportId, callId: res.callId, status: res.status, waited: false });
    } catch (e) {
      if (!keepKeyAfter(e)) dialKey.current = null;
      if (e instanceof ApiError && e.code === "test_destination_changed") profile.current = null;
      const changed = e instanceof ApiError && e.code === "phone_changed";
      const message = changed ? PHONE_CHANGED : e instanceof ApiError ? (live ? e.message : testCallErrorMessage(e)) : "Could not place the call.";
      if (changed) {
        // Nothing was dialed. Reload the applicant and make the user confirm again.
        setConfirm(false);
        void refresh();
        onRefresh?.();
      }
      setError(message);
      toast("error", message);
      setPhase({ kind: "form" });
    }
  }

  // Poll until the call ends or we give up.
  const callId = phase.kind === "placed" ? phase.callId : null;
  const finished = phase.kind === "placed" && (phase.status === "ended" || phase.status === "failed");
  useEffect(() => {
    if (!callId || finished) return;
    const started = Date.now();
    const timer = setInterval(async () => {
      try {
        const call = await api.call(callId);
        setPhase((p) => (p.kind === "placed" ? { ...p, status: call.status } : p));
        if (call.status === "ended" || call.status === "failed") { placed.current?.(); clearInterval(timer); }
      } catch { /* keep polling */ }
      if (Date.now() - started > POLL_LIMIT_MS) {
        clearInterval(timer);
        setPhase((p) => (p.kind === "placed" ? { ...p, waited: true } : p));
      }
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [callId, finished]);

  if (phase.kind === "placed") return <Status phase={phase} live={live} onClose={onClose} />;

  const rows: [string, string | number | null][] = [
    ["Name", candidate.name], ["College", candidate.college], ["Graduation", candidate.graduation_year], ["City", candidate.city],
  ];

  return (
    <div>
      <SegmentedControl label="Call mode" value={mode} onChange={(m) => { if (busy) return; setMode(m); setConfirm(false); setError(null); }}
        options={[{ value: "test", label: "Test call" }, { value: "live", label: "Live call", disabled: !liveAllowed }]} />
      {!liveAllowed && <p className="t-small mt-2 text-ink-3">Live calls are off for this deployment.</p>}

      {live ? (
        <div className="mt-4 flex items-start gap-3 rounded-xl border border-[#E8C58A] bg-warn-soft px-4 py-3.5 text-warn">
          <Phone className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} />
          <div>
            <div className="t-body-m text-ink">Rings the applicant: {maskPhone(candidate.phone)}</div>
            <div className="t-small mt-0.5">This is a real call to a real person. They will hear an AI interviewer.</div>
          </div>
        </div>
      ) : (
        <div className="mt-4">
          <div className="flex items-start gap-3 rounded-xl border border-dashed border-accent/60 bg-accent-soft px-4 py-3.5">
            <Phone className="mt-0.5 size-4 shrink-0 text-accent" strokeWidth={1.75} />
            <div>
              <div className="t-body-m">{demo ? "Simulated call, no phone rings" : "Test call to a number you choose"}</div>
              <div className="t-small mt-0.5 text-ink-2">
                {candidate.self_test ? "A new test profile is created for this number."
                  : "The applicant is never contacted and their details are not sent. The call is recorded and shown as a test."}
              </div>
            </div>
          </div>
          <div className="mt-4">
            <TesterFields form={form} settings={settings} disabled={phase.kind === "placing"}
              resumeError={resumeError} resumeBusy={phase.kind === "placing" && phase.step === "resume"} />
          </div>
        </div>
      )}

      {live && (
        <div className="mt-4 overflow-hidden rounded-xl border border-line">
          <div className="t-label border-b border-line bg-sunken px-4 py-2.5 text-ink-3">The agent will know</div>
          {rows.map(([k, v]) => (
            <div key={k} className="flex min-h-[41px] items-center justify-between border-b border-line px-4 last:border-0">
              <span className="t-small text-ink-3">{k}</span>
              {v == null || v === "" ? (
                <span className="flex items-center gap-2"><span className="t-body-m text-warn">Missing</span><Chip tone="warn">Will ask</Chip></span>
              ) : <span className="t-body-m">{v}</span>}
            </div>
          ))}
        </div>
      )}

      {live && (
        <div className="mt-4">
          <Checkbox id="confirm-live" checked={confirm} onChange={setConfirm}>
            I confirm {candidate.name ?? "this applicant"} applied for this role and expects a call from HireRight Tech.
          </Checkbox>
        </div>
      )}
      {settingsFailed && <button type="button" onClick={retrySettings} className="t-small-m mt-2 cursor-pointer text-ink underline">Retry loading settings</button>}
      {error && <p role="alert" className="t-small mt-3 text-bad">{error}</p>}

      <div className="mt-5 flex items-center justify-end gap-2">
        {!busy && <Button variant="ghost" onClick={onClose}>Cancel</Button>}
        <Button variant="primary" onClick={place} loading={phase.kind === "placing"} disabled={live ? !confirm || !liveAllowed : !form.ready}>
          {live ? "Place live call" : "Place test call"}
        </Button>
      </div>
    </div>
  );
}

function Status({ phase, live, onClose }: {
  phase: Extract<Phase, { kind: "placed" }>; live: boolean; onClose: () => void;
}) {
  const label = { pending: "Call placed, syncing", queued: "Calling", ended: "Call finished", failed: "Call failed" }[phase.status];
  const tone = phase.status === "ended" ? "good" : phase.status === "failed" ? "bad" : "warn";
  return (
    <div>
      <div className="flex items-center gap-3 rounded-xl border border-line px-4 py-4">
        <Chip tone={tone}>{label}</Chip>
        <p className="t-body text-ink-2">
          {phase.status === "ended" ? "The report is ready."
            : phase.status === "failed" ? "The provider rejected the call."
            : phase.status === "pending" && !phase.waited ? "The provider accepted the call. Syncing the record."
            : phase.waited ? "Still waiting. The report appears when the call ends."
            : live ? "Ringing the applicant. This updates on its own." : "This updates on its own."}
        </p>
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Close</Button>
        <Link href={live ? `/dashboard/candidates/${phase.reportId}` : `/dashboard/candidates/${phase.reportId}?call=${phase.callId}`} onClick={onClose}
          className="t-body-m rounded-lg border border-primary bg-primary px-[18px] py-2.5 text-on-primary hover:bg-[#2a2a2a]">View report</Link>
      </div>
    </div>
  );
}
