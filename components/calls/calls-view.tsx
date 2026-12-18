"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Call, Candidate } from "@/lib/contract";
import { api } from "@/lib/ui/api";
import { useData } from "@/components/data-provider";
import { Avatar } from "@/components/ui/avatar";
import { Chip, type Tone } from "@/components/ui/chip";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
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

  useEffect(() => {
    if (!candidates) return;
    let live = true;
    const called = candidates.filter((c) => c.latestCall).slice(0, 60);
    Promise.all(called.map(async (candidate) => (await api.candidate(candidate.id)).calls.map((call) => ({ call, candidate }))))
      .then((all) => live && setRows(all.flat().sort((a, b) => Date.parse(b.call.created_at) - Date.parse(a.call.created_at))))
      .catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [candidates]);

  const cols = "minmax(200px,1.5fr) 130px 120px 120px 84px 84px 120px 90px";

  return (
    <div>
      <h1 className="t-display-m">Calls</h1>
      <p className="t-body mt-1 text-ink-2">Every call placed from this dashboard, newest first.</p>
      <div className="mt-6 overflow-x-auto rounded-xl border border-line bg-surface">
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
        {rows?.length === 0 && (
          <div className="px-6 py-14 text-center"><div className="t-heading">No calls yet</div>
            <p className="t-body mt-1 text-ink-3">Calls you place show up here.</p></div>
        )}
        {rows?.map(({ call, candidate }) => {
          const out = call.post_call?.call_outcome ? OUTCOME[call.post_call.call_outcome] : null;
          const verdict = call.post_call?.recommendation ? VERDICT[call.post_call.recommendation] : null;
          return (
            <div key={call.id} style={{ gridTemplateColumns: cols }} className="grid min-w-[980px] items-center gap-4 border-b border-line px-5 py-3 last:border-0 hover:bg-[#fcfcfb]">
              <div className="flex min-w-0 items-center gap-3"><Avatar name={candidate.name} size={32} />
                <Link href={`/dashboard/candidates/${candidate.id}`} className="t-body-m truncate hover:underline">{candidate.name}</Link></div>
              <div className="t-small text-ink-2">{when(call.created_at)}</div>
              <div><Chip tone={STATUS[call.status].tone}>{STATUS[call.status].label}</Chip></div>
              <div>{out ? <Chip tone={out.tone}>{out.label}</Chip> : <span className="text-ink-3">-</span>}</div>
              <div className="t-small tabular-nums text-ink-2">{duration(call.call_duration)}</div>
              <div className="t-small capitalize text-ink-2">{call.mode ?? "-"}</div>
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
