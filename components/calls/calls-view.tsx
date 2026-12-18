"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Call, Candidate } from "@/lib/contract";
import { api } from "@/lib/ui/api";
import { useData } from "@/components/data-provider";
import { Avatar } from "@/components/ui/avatar";
import { Chip, TestChip, type Tone } from "@/components/ui/chip";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented";
import { OUTCOME, VERDICT, duration, when } from "@/lib/ui/format";

type Row = { call: Call; candidate: Candidate };
const STATUS: Record<Call["status"], { label: string; tone: Tone }> = {
  pending: { label: "Starting", tone: "warn" }, queued: { label: "Calling", tone: "warn" },
  ended: { label: "Ended", tone: "neutral" }, failed: { label: "Failed", tone: "bad" },
};

export function CallsView() {
  const { candidates, error, refresh } = useData();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [mode, setMode] = useState<"live" | "test">("live");
  const isTest = (r: Row) => r.call.mode === "test";
  const liveCount = rows?.filter((r) => !isTest(r)).length ?? 0;
  const testCount = rows?.filter(isTest).length ?? 0;
  const shown = rows?.filter((r) => isTest(r) === (mode === "test")) ?? null;

  useEffect(() => {
    if (!candidates) return;
    let live = true;
    const called = candidates.filter((c) => c.latestCall || c.latestTestCall).slice(0, 60);
    Promise.all(called.map(async (candidate) => (await api.candidate(candidate.id)).calls.map((call) => ({ call, candidate }))))
      .then((all) => live && setRows(all.flat().sort((a, b) => Date.parse(b.call.created_at) - Date.parse(a.call.created_at))))
      .catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [candidates]);

  const cols = "minmax(200px,1.5fr) 130px 120px 120px 84px 84px 120px 90px";

  return (
    <div>
      <h1 className="t-display-m">Calls</h1>
      <p className="t-body mt-1 text-ink-2">Newest first. Live and test calls are kept apart.</p>
      <div className="mt-5 max-w-[340px]">
        <SegmentedControl label="Call type" value={mode} onChange={setMode}
          options={[{ value: "live", label: `Live ${liveCount}` }, { value: "test", label: `Test ${testCount}` }]} />
      </div>
      {mode === "test" && (
        <div role="status" className="t-small mt-4 flex items-center gap-2.5 rounded-lg border border-dashed border-accent bg-accent-soft px-4 py-2.5">
          <TestChip className="bg-surface" /> Test calls ring the team phone. They never count toward results.
        </div>
      )}
      <div className="mt-4 overflow-x-auto rounded-xl border border-line bg-surface">
        <div style={{ gridTemplateColumns: cols }} className="t-label grid min-w-[980px] items-center gap-4 border-b border-line bg-sunken px-5 py-2.5 text-ink-3">
          <div>Candidate</div><div>Started</div><div>Status</div><div>Result</div><div>Length</div><div>Mode</div><div>Verdict</div><div />
        </div>
        {(!rows && !error && !failed) && Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="flex items-center gap-4 border-b border-line px-5 py-4"><Skeleton className="size-8 rounded-full" /><Skeleton className="h-4 w-48" /></div>
        ))}
        {(error || failed) && (
          <div className="px-6 py-14 text-center"><div className="t-heading">Could not load calls</div>
            <Button className="mt-3" onClick={() => { setFailed(false); void refresh(); }}>Try again</Button></div>
        )}
        {shown?.length === 0 && (
          <div className="px-6 py-14 text-center"><div className="t-heading">{mode === "test" ? "No test calls yet" : "No live calls yet"}</div>
            <p className="t-body mt-1 text-ink-3">{mode === "test" ? "Place a test call from the candidates list." : "Live calls show up here."}</p></div>
        )}
        {shown?.map(({ call, candidate }) => {
          const out = call.post_call?.call_outcome ? OUTCOME[call.post_call.call_outcome] : null;
          const verdict = call.post_call?.recommendation ? VERDICT[call.post_call.recommendation] : null;
          return (
            <div key={call.id} style={{ gridTemplateColumns: cols }} className={`grid min-w-[980px] items-center gap-4 border-b border-line px-5 py-3 last:border-0 ${mode === "test" ? "bg-accent-soft/25 hover:bg-accent-soft/40" : "hover:bg-[#fcfcfb]"}`}>
              <div className="flex min-w-0 items-center gap-3"><Avatar name={candidate.name} size={32} />
                <Link href={`/dashboard/candidates/${candidate.id}`} className="t-body-m truncate hover:underline">{candidate.name}</Link></div>
              <div className="t-small text-ink-2">{when(call.created_at)}</div>
              <div><Chip tone={STATUS[call.status].tone}>{STATUS[call.status].label}</Chip></div>
              <div>{out ? <Chip tone={out.tone}>{out.label}</Chip> : <span className="text-ink-3">-</span>}</div>
              <div className="t-small tabular-nums text-ink-2">{duration(call.call_duration)}</div>
              <div className="t-small text-ink-2">{call.mode === "test" ? <TestChip /> : "Live"}</div>
              <div>{verdict ? <Chip tone={verdict.tone}>{verdict.label}</Chip> : <span className="text-ink-3">-</span>}</div>
              <div className="flex justify-end">
                <Link href={`/dashboard/candidates/${candidate.id}`} className="t-body-m rounded-lg border border-line-strong bg-surface px-3.5 py-1.5 hover:bg-sunken">Open</Link>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
