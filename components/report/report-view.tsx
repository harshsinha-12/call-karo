"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { Call, CandidateDetail } from "@/lib/contract";
import { api, ApiError } from "@/lib/ui/api";
import { useData } from "@/components/data-provider";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardLabel } from "@/components/ui/card";
import { Chip, TestChip, type Tone } from "@/components/ui/chip";
import { Meter } from "@/components/ui/meter";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { shouldPoll } from "@/lib/ui/candidates";
import { cooldownEnd, cooldownMessage, remainingSeconds } from "@/lib/ui/cooldown";
import { LANGUAGE, OWNERSHIP, VERDICT, clock, duration, sub, when, plural } from "@/lib/ui/format";
import { AudioPlayer } from "./audio-player";
import { CallDialog } from "@/components/call/call-dialog";
import { ResumePanel } from "@/components/resume/resume-panel";

export function ReportView({ id }: { id: string }) {
  const { settings, refresh } = useData();
  const toast = useToast();
  const [detail, setDetail] = useState<CandidateDetail | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [judging, setJudging] = useState(false);
  // Epoch ms when the per-call judge cooldown ends, from a 429 judge_cooldown. Null when not cooling down.
  const [cooldown, setCooldown] = useState<{ callId: string; until: number } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!cooldown) return;
    const t = setInterval(() => {
      const n = Date.now();
      setNow(n);
      if (remainingSeconds(cooldown.until, n) === 0) setCooldown(null);
    }, 1000);
    return () => clearInterval(t);
  }, [cooldown]);
  const [enriching, setEnriching] = useState(false);
  const [callOpen, setCallOpen] = useState(false);

  const load = useCallback(async () => {
    try { setDetail(await api.candidate(id)); setError(null); }
    catch (e) { setError(e instanceof ApiError ? e : new ApiError(0, "unknown", "Something went wrong.")); }
  }, [id]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);

  const callParam = useSearchParams().get("call");
  const { call, latestLive, testCalls, otherCalls, focused } = useMemo(() => {
    const sorted = detail ? [...detail.calls].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)) : [];
    const live = sorted.filter((c) => c.mode === "live");
    return {
      // Only calls explicitly marked live can drive the screening report. mode null is shown apart, as unclassified.
      call: live.find((c) => c.id === callParam) ?? live[0] ?? null,
      latestLive: live[0] ?? null,
      testCalls: sorted.filter((c) => c.mode === "test"),
      otherCalls: sorted.filter((c) => c.mode !== "live" && c.mode !== "test"),
      // ?call= can name any call. A non-live one is highlighted in its own section, never promoted to the report.
      focused: sorted.find((c) => c.id === callParam && c.mode !== "live")?.id ?? null,
    };
  }, [detail, callParam]);

  // Keep refreshing while the latest call is still in flight.
  // Demo calls are simulated and never finish, and stale pending records stop polling after ten minutes.
  const inFlight = detail ? shouldPoll(detail.calls, settings?.flags.demo ?? false) : false;
  const [, tick] = useState(0);
  useEffect(() => {
    if (!inFlight) return;
    const t = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, [inFlight]);
  useEffect(() => {
    if (!focused || !detail) return;
    document.getElementById(`call-${focused}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [focused, detail]);
  const liveInFlight = call?.status === "pending" || call?.status === "queued";
  useEffect(() => {
    if (!inFlight) return;
    const t = setInterval(() => void load(), 4000);
    return () => clearInterval(t);
  }, [inFlight, load]);
  // When a call finishes here, revalidate the shared candidate summaries too.
  const wasInFlight = useRef(false);
  useEffect(() => {
    if (wasInFlight.current && !inFlight) void refresh();
    wasInFlight.current = inFlight;
  }, [inFlight, refresh]);

  if (error) {
    return (
      <div className="mx-auto mt-24 max-w-sm text-center">
        <div className="t-heading">{error.status === 404 ? "Candidate not found" : "Could not load this report"}</div>
        <p className="t-body mb-4 mt-1 text-ink-3">{error.message}</p>
        <div className="flex justify-center gap-2">
          <Link href="/dashboard" className="t-body-m rounded-lg border border-line-strong bg-surface px-[18px] py-2.5 hover:bg-sunken">Back to candidates</Link>
          {error.status !== 404 && <Button variant="primary" onClick={load}>Try again</Button>}
        </div>
      </div>
    );
  }
  if (!detail) return <ReportSkeleton />;

  const flags = settings?.flags;
  const pc = call?.post_call ?? null;
  const judge = flags?.judge ? call?.judge ?? null : null;
  const coolLeft = cooldown && call && cooldown.callId === call.id ? remainingSeconds(cooldown.until, now) : 0;
  const verdict = pc?.recommendation ? VERDICT[pc.recommendation] : null;
  const showPriority = !!flags && (flags.enrichment || flags.demo);
  const priority = showPriority ? detail.priority : null;
  const evidenceRows = judge?.evidence.length
    ? judge.evidence.map((e) => ({ title: e.question, quote: e.quote, note: e.assessment, a: e.agent_score ?? null, j: e.judge_score ?? null }))
    : (pc?.evidence ?? []).map((e) => ({ title: e, quote: null, note: null, a: null as number | null, j: null as number | null }));

  async function rerun() {
    if (!call) return;
    setJudging(true);
    try { await api.judge(call.id); await load(); await refresh(); toast("success", "Judge finished."); }
    catch (e) {
      if (e instanceof ApiError && e.code === "judge_cooldown") {
        const n = Date.now();
        setNow(n);
        setCooldown({ callId: call.id, until: cooldownEnd(n, e.retryAfterSeconds) });
      } else toast("error", e instanceof ApiError ? e.message : "Judge failed.");
    }
    finally { setJudging(false); }
  }
  async function enrich() {
    setEnriching(true);
    try { await api.enrich(id); await load(); await refresh(); toast("success", "Profile checked."); }
    catch (e) { toast("error", e instanceof ApiError ? e.message : "Enrichment failed."); }
    finally { setEnriching(false); }
  }

  const resumePanel = (
    <ResumePanel candidateId={id} resume={detail.resume ?? null} onChange={(resume) => setDetail((d) => (d ? { ...d, resume } : d))} />
  );

  return (
    <div>
      <nav aria-label="Breadcrumb" className="t-small mb-6 flex items-center gap-2 text-ink-3">
        <Link href="/dashboard" className="hover:text-ink">Candidates</Link>
        <span aria-hidden>/</span>
        <span className="text-ink">{detail.name ?? "Unnamed applicant"}</span>
      </nav>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Avatar name={detail.name} size={58} />
          <div>
            <h1 className="t-display-m">{detail.name ?? "Unnamed applicant"}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <span className="t-body text-ink-2">{sub(detail) || "No details on file"}</span>
              {verdict && <Chip tone={verdict.tone}>{verdict.label}</Chip>}
              {pc?.language_used && <Chip>{LANGUAGE[pc.language_used]}</Chip>}
              {call?.call_duration != null && <Chip>{duration(call.call_duration)}</Chip>}
              {liveInFlight && <Chip tone="warn">Call in progress</Chip>}
            </div>
          </div>
        </div>
        <div className="flex gap-3">
          {flags?.judge && call && (
            <Button onClick={rerun} loading={judging} disabled={call.status !== "ended" || coolLeft > 0} aria-describedby={coolLeft > 0 ? "judge-cooldown" : undefined}>
              {coolLeft > 0 ? `Re-run in ${coolLeft}s` : "Re-run judge"}
            </Button>
          )}
          <Button variant="primary" onClick={() => setCallOpen(true)}>{call || testCalls.length || otherCalls.length ? "Call again" : "Call"}</Button>
        </div>
      </div>

      {coolLeft > 0 && <p id="judge-cooldown" role="status" className="t-small mt-3 text-right text-ink-3">{cooldownMessage(coolLeft)}</p>}

      {!call ? (
        <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
          <Card className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <div className="t-heading">{detail.self_test ? "Test profile" : "No live calls yet"}</div>
            <p className="t-body mb-4 mt-1 text-ink-3">{testCalls.length ? (detail.self_test ? "Test calls for this profile are listed below." : "Test calls are listed below and never count as results.") : "Place a call to get a screening report."}</p>
            <Button variant="primary" onClick={() => setCallOpen(true)}>Call</Button>
          </Card>
          <div className="space-y-5">
            {resumePanel}
            {showPriority && !detail.self_test && <PriorityCard detail={detail} priority={priority} enriching={enriching} onEnrich={enrich} canCheck={!!flags?.enrichment} />}
          </div>
        </div>
      ) : (
        <>
        {latestLive && call.id !== latestLive.id && (
          <div role="status" className="t-small mt-6 flex items-center justify-between gap-3 rounded-lg bg-sunken px-4 py-2.5 text-ink-2">
            <span>You are viewing an earlier live call from {when(call.created_at)} IST.</span>
            <Link href={`/dashboard/candidates/${id}`} className="t-small-m text-ink hover:underline">Show latest</Link>
          </div>
        )}
        <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-5">
            <Card className="p-6">
              <CardLabel>Summary for HR</CardLabel>
              {pc?.hr_summary ? (
                <p className="t-body mt-3 max-w-[70ch]" style={{ fontSize: 14 }}>{pc.hr_summary}</p>
              ) : (
                <p className="t-body mt-3 text-ink-3">{liveInFlight ? "Waiting for the call to finish." : "No summary was returned for this call."}</p>
              )}
              {pc?.recommendation_reason && verdict && (
                <div className={`t-small mt-5 rounded-lg px-3.5 py-3 ${toneBox(verdict.tone)}`}>
                  <span className="t-small-m mr-2.5">Why {verdict.label.toLowerCase()}</span>{pc.recommendation_reason}
                </div>
              )}
              {(pc?.strengths?.length || pc?.gaps?.length) ? (
                <div className="mt-5 grid gap-5 sm:grid-cols-2">
                  <Bullets title="Strengths" items={pc.strengths} dot="bg-good" />
                  <Bullets title="Gaps" items={pc.gaps} dot="bg-warn" />
                </div>
              ) : null}
              {judge === null && flags?.judge && call.judge_error && (
                <p className="t-small mt-4 rounded-lg bg-bad-soft px-3.5 py-2.5 text-bad">Judge could not finish: {call.judge_error}</p>
              )}
            </Card>

            <Card className="p-6">
              <div className="flex items-center justify-between">
                <CardLabel>Recording</CardLabel>
                {call.call_duration != null && <span className="t-mono text-ink-3">{clock(call.call_duration)}</span>}
              </div>
              <div className="mt-4">
                <AudioPlayer src={call.recordingUrl} callId={call.id} fallbackDuration={call.call_duration} />
              </div>
            </Card>

            <Card className="p-6">
              <div className="flex items-center justify-between">
                <CardLabel>Technical evidence</CardLabel>
                {pc?.technical_score != null && (
                  <span className="t-label text-ink-3">
                    Agent{judge && <> · Judge</>}
                  </span>
                )}
              </div>
              {evidenceRows.length ? (
                <ul className="mt-4 border-t border-line">
                  {evidenceRows.map((r, i) => (
                    <li key={i} className="flex items-start justify-between gap-6 border-b border-line py-4 last:border-0 last:pb-0">
                      <div className="min-w-0">
                        <div className="t-body-m">{r.title}</div>
                        {r.quote && <p className="t-small mt-1 text-ink-2">“{r.quote}”</p>}
                        {r.note && <p className="t-small mt-1 text-ink-3">{r.note}</p>}
                      </div>
                      {(r.a != null || r.j != null) && (
                        <div className="t-mono flex shrink-0 items-center gap-3 tabular-nums" aria-label={`Agent ${r.a ?? "none"} of 5, judge ${r.j ?? "none"} of 5`}>
                          <span>{r.a ?? "-"} / 5</span>
                          <span className={r.a != null && r.j != null && Math.abs(r.a - r.j) >= 2 ? "text-warn" : "text-ink-3"}>{r.j ?? "-"} / 5</span>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="t-body mt-3 text-ink-3">No technical evidence recorded.</p>
              )}
            </Card>

            {call.transcript && <Transcript text={call.transcript} />}
          </div>

          <div className="space-y-5">
            <Card className="p-6">
              <CardLabel>Scores</CardLabel>
              <div className="mt-4 space-y-4">
                <Score label={judge ? "Technical (agent)" : "Technical"} value={pc?.technical_score ?? null} />
                {judge && (
                  <div>
                    <Score label="Technical (judge)" value={judge.technical_score} />
                    <p className={`t-small mt-2 ${judge.agreement === "needs_review" ? "text-warn" : "text-ink-3"}`}>
                      {judge.agreement === "agrees" ? "Agrees with the agent, no review needed"
                        : judge.agreement === "needs_review" ? "Differs from the agent, review the evidence" : "No comparison available"}
                    </p>
                  </div>
                )}
                <Score label="Communication" value={pc?.communication_score ?? null} />
              </div>
            </Card>

            <Card className="p-6">
              <CardLabel>Confirmed on the call</CardLabel>
              <dl className="mt-3">
                <Row k="College" v={pc?.college ?? null} />
                <Row k="Graduation" v={pc?.graduation_year ?? null} />
                <Row k="City" v={pc?.city ?? null} />
                <Row k="Notice period" v={pc?.notice_period ?? (pc?.notice_period_days != null ? plural(pc.notice_period_days, "day") : null)} />
                <Row k="Project ownership" v={pc?.project_ownership ? OWNERSHIP[pc.project_ownership] : null} />
                <Row k="Red flags" v={pc ? (pc.red_flags?.length ? pc.red_flags.join(", ") : "None") : null} />
                {pc?.callback_time && <Row k="Callback" v={pc.callback_time} />}
                {pc?.details_corrected && <Row k="Corrections" v={pc.details_corrected} />}
              </dl>
              <p className="t-small mt-3 text-ink-3">{when(call.created_at)} IST</p>
              <div className="mt-4 border-t border-line pt-3">
                <div className="t-label mb-1.5 text-ink-3">On file, not confirmed</div>
                <p className="t-small text-ink-2">{sub(detail) || "Nothing on file"}</p>
              </div>
            </Card>

            {resumePanel}
            {showPriority && !detail.self_test && <PriorityCard detail={detail} priority={priority} enriching={enriching} onEnrich={enrich} canCheck={!!flags?.enrichment} />}
          </div>
        </div>
        </>
      )}

      {testCalls.length > 0 && <TestCalls calls={testCalls} focused={focused} />}
      {otherCalls.length > 0 && <OtherCalls calls={otherCalls} focused={focused} />}

      <CallDialog open={callOpen} candidate={detail} onClose={() => setCallOpen(false)} onPlaced={() => { void load(); void refresh(); }} onRefresh={() => void load()} />
    </div>
  );
}

function Signals({ e }: { e: NonNullable<CandidateDetail["enrichment"]> }) {
  const gh = e.github;
  const li = e.linkedin;
  const github = gh ? [
    gh.public_repos != null && plural(gh.public_repos, "public repo"),
    gh.followers != null && plural(gh.followers, "follower"),
    gh.has_bio && "Bio on profile",
  ].filter(Boolean) as string[] : [];
  const linkedin = li ? [
    li.current_role, li.headline,
    li.years_experience != null && `${plural(li.years_experience, "year")} of experience`,
    li.education_present && "Education listed",
  ].filter(Boolean) as string[] : [];
  if (!github.length && !linkedin.length) return null;
  return (
    <div className="mt-4 space-y-3 border-t border-line pt-3">
      {github.length > 0 && <SignalGroup title="GitHub" items={github} />}
      {linkedin.length > 0 && <SignalGroup title="LinkedIn" items={linkedin} />}
      <p className="t-small text-ink-3">Public profile data. Unverified.</p>
    </div>
  );
}

function SignalGroup({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <div className="t-label mb-1.5 text-ink-3">{title}</div>
      <ul className="space-y-1">
        {items.map((i) => <li key={i} className="t-small text-ink-2">{i}</li>)}
      </ul>
    </div>
  );
}

function toneBox(tone: Tone) {
  return { good: "bg-good-soft text-good", warn: "bg-warn-soft text-warn", bad: "bg-bad-soft text-bad", neutral: "bg-sunken text-ink-2", accent: "bg-accent-soft text-accent" }[tone];
}

function Score({ label, value }: { label: string; value: number | null }) {
  return (
    <div>
      <div className="flex items-center justify-between">
        <span className="t-body">{label}</span>
        <span className="t-body-m tabular-nums">{value ?? "-"}</span>
      </div>
      <div className="mt-2"><Meter value={value} label={label} /></div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string | number | null | undefined }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line py-2.5 last:border-0">
      <dt className="t-small text-ink-3">{k}</dt>
      <dd className="t-body-m text-right">{v ?? <span className="text-ink-3">Not confirmed</span>}</dd>
    </div>
  );
}

function Bullets({ title, items, dot }: { title: string; items: string[] | null; dot: string }) {
  if (!items?.length) return null;
  return (
    <div>
      <div className="t-label mb-2 text-ink-3">{title}</div>
      <ul className="space-y-1.5">
        {items.map((s) => <li key={s} className="t-small flex gap-2.5 text-ink-2"><span className={`mt-1.5 size-1.5 shrink-0 rounded-full ${dot}`} />{s}</li>)}
      </ul>
    </div>
  );
}

function Transcript({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Card className="p-6">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full cursor-pointer items-center justify-between">
        <CardLabel>Transcript</CardLabel>
        <ChevronDown className={`size-4 text-ink-3 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <pre className="t-small mt-4 max-h-[420px] overflow-auto whitespace-pre-wrap font-sans text-ink-2">{text}</pre>}
    </Card>
  );
}

function PriorityCard({ detail, priority, enriching, onEnrich, canCheck }: {
  detail: CandidateDetail; priority: CandidateDetail["priority"]; enriching: boolean; onEnrich: () => void; canCheck: boolean;
}) {
  const hasProfile = !!(detail.github_url || detail.linkedin_url);
  return (
    <Card className="p-6">
      <div className="flex items-center justify-between">
        <CardLabel>Call priority</CardLabel>
        <Chip>Unverified</Chip>
      </div>
      {priority ? (
        <>
          <div className="mt-4 flex items-baseline gap-2">
            <span className="t-display-l">{priority.score}</span>
            <span className="t-mono text-ink-3">/ 100</span>
          </div>
          <ul className="mt-4 space-y-2.5">
            {priority.reasons.slice(0, 4).map((r) => (
              <li key={r} className="t-small flex items-center gap-2.5 text-ink-2"><span className="size-1.5 shrink-0 rounded-full bg-good" />{r}</li>
            ))}
          </ul>
          {priority.reasons.length > 4 && (
            <details className="group mt-2.5">
              <summary className="t-small-m cursor-pointer list-none text-ink-3 hover:text-ink [&::-webkit-details-marker]:hidden">
                <span className="group-open:hidden">Show {priority.reasons.length - 4} more</span><span className="hidden group-open:inline">Show less</span>
              </summary>
              <ul className="mt-2.5 space-y-2.5">
                {priority.reasons.slice(4).map((r) => (
                  <li key={r} className="t-small flex items-center gap-2.5 text-ink-2"><span className="size-1.5 shrink-0 rounded-full bg-good" />{r}</li>
                ))}
              </ul>
            </details>
          )}
          {detail.enrichment && !priority.reasons.length && <Signals e={detail.enrichment} />}
          <p className="t-small mt-3 text-ink-3">Public profile data. Unverified.</p>
          {detail.enrichment && (detail.enrichment.suggested.college || detail.enrichment.suggested.city) && (
            <p className="t-small mt-4 border-t border-line pt-3 text-ink-3">
              Suggested from profile: {[detail.enrichment.suggested.college?.value, detail.enrichment.suggested.city?.value].filter(Boolean).join(", ")}
            </p>
          )}
        </>
      ) : (
        <div className="mt-3">
          <p className="t-small text-ink-3">{hasProfile ? (canCheck ? "Not checked yet." : "No seeded priority for this applicant. Profile checks are off on this deployment.") : "Add a GitHub or LinkedIn profile to score priority."}</p>
          {hasProfile && canCheck && <Button className="mt-3" loading={enriching} onClick={onEnrich}>Check profile</Button>}
        </div>
      )}
    </Card>
  );
}

function OtherCalls({ calls, focused }: { calls: Call[]; focused: string | null }) {
  return (
    <section aria-label="Unclassified calls" className="mt-10">
      <div className="flex items-center gap-3">
        <h2 className="t-heading">Unclassified calls</h2>
        <Chip>Unclassified</Chip>
        <span className="t-small text-ink-3">Not matched to a call placed here. Kept out of live results.</span>
      </div>
      <ul className="mt-4 divide-y divide-line rounded-xl border border-line bg-surface">
        {calls.map((c) => (
          <li key={c.id} id={`call-${c.id}`} aria-current={c.id === focused || undefined} className={`flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 ${c.id === focused ? "bg-accent-soft ring-2 ring-inset ring-accent" : ""}`}>
            <span className="t-body-m">{when(c.created_at)} IST</span>
            <span className="t-small text-ink-3">{c.call_duration != null ? duration(c.call_duration) : "No duration"}</span>
            <span className="t-small flex-1 text-ink-2">{c.post_call?.hr_summary ?? "No summary."}</span>
            <div className="basis-full"><AudioPlayer src={c.recordingUrl} callId={c.id} fallbackDuration={c.call_duration} /></div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function TestCalls({ calls, focused }: { calls: Call[]; focused: string | null }) {
  return (
    <section aria-label="Test calls" className="mt-10">
      <div className="flex items-center gap-3">
        <h2 className="t-heading">Test calls</h2>
        <TestChip />
        <span className="t-small text-ink-3">{plural(calls.length, "call")}, kept apart from live results</span>
      </div>
      <div className="mt-4 space-y-4">
        {calls.map((c) => <TestCallCard key={c.id} call={c} focused={c.id === focused} />)}
      </div>
    </section>
  );
}

function TestCallCard({ call, focused }: { call: Call; focused: boolean }) {
  const pc = call.post_call;
  const verdict = pc?.recommendation ? VERDICT[pc.recommendation] : null;
  const evidence = call.judge?.evidence.length ? call.judge.evidence.map((e) => ({ t: e.question, q: e.quote })) : (pc?.evidence ?? []).map((e) => ({ t: e, q: null }));
  return (
    <div id={`call-${call.id}`} aria-current={focused || undefined} className={`overflow-hidden rounded-xl border border-dashed border-accent/60 bg-surface ${focused ? "ring-2 ring-accent ring-offset-2" : ""}`}>
      <div role="status" className="t-small flex flex-wrap items-center gap-x-3 gap-y-1 bg-accent-soft px-5 py-2.5 text-ink">
        <TestChip className="bg-surface" />
        <span>{call.test_consent ? "Test call. Rang the number entered by the tester, not an applicant." : "Test call. Rang a test phone, not the applicant."}</span>
        <span className="ml-auto text-ink-3">{when(call.created_at)} IST{call.call_duration != null && ` · ${duration(call.call_duration)}`}</span>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 p-5 lg:grid-cols-[minmax(0,1fr)_240px]">
        <div className="space-y-4">
          <p className="t-body text-ink-2">{pc?.hr_summary ?? (call.status === "ended" ? "No summary was returned." : "Waiting for the call to finish.")}</p>
          <AudioPlayer src={call.recordingUrl} callId={call.id} fallbackDuration={call.call_duration} />
          {evidence.length > 0 && (
            <ul className="border-t border-line">
              {evidence.map((e, i) => (
                <li key={i} className="border-b border-line py-3 last:border-0">
                  <div className="t-body-m">{e.t}</div>
                  {e.q && <p className="t-small mt-0.5 text-ink-2">“{e.q}”</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {verdict && <Chip tone={verdict.tone}>{verdict.label}</Chip>}
            {pc?.language_used && <Chip>{LANGUAGE[pc.language_used]}</Chip>}
            {call.status !== "ended" && <Chip tone="warn">{call.status === "failed" ? "Failed" : "In progress"}</Chip>}
          </div>
          <Score label="Technical" value={pc?.technical_score ?? null} />
          <Score label="Communication" value={pc?.communication_score ?? null} />
        </div>
      </div>
    </div>
  );
}

function ReportSkeleton() {
  return (
    <div aria-busy>
      <Skeleton className="mb-6 h-4 w-40" />
      <div className="flex items-center gap-4"><Skeleton className="size-[58px] rounded-full" /><div className="space-y-2"><Skeleton className="h-7 w-56" /><Skeleton className="h-4 w-72" /></div></div>
      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="space-y-5"><Skeleton className="h-44 rounded-xl" /><Skeleton className="h-28 rounded-xl" /><Skeleton className="h-64 rounded-xl" /></div>
        <div className="space-y-5"><Skeleton className="h-52 rounded-xl" /><Skeleton className="h-64 rounded-xl" /></div>
      </div>
    </div>
  );
}
