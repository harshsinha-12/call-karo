"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { CallListItem } from "@/lib/contract";
import { api } from "@/lib/ui/api";
import { Avatar } from "@/components/ui/avatar";
import { Chip, TestChip, type Tone } from "@/components/ui/chip";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented";
import { OUTCOME, VERDICT, when } from "@/lib/ui/format";

const STATUS: Record<CallListItem["status"], { label: string; tone: Tone }> = {
  pending: { label: "Syncing", tone: "warn" }, queued: { label: "Calling", tone: "warn" },
  ended: { label: "Ended", tone: "neutral" }, failed: { label: "Failed", tone: "bad" },
};

export function CallsView() {
  const [rows, setRows] = useState<CallListItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [mode, setMode] = useState<"live" | "test" | "other">("live");
  const kind = (r: CallListItem): "live" | "test" | "other" => (r.mode === "live" ? "live" : r.mode === "test" ? "test" : "other");
  const isTest = (r: CallListItem) => r.mode === "test";
  const liveCount = rows?.filter((r) => kind(r) === "live").length ?? 0;
  const testCount = rows?.filter(isTest).length ?? 0;
  const otherCount = rows?.filter((r) => kind(r) === "other").length ?? 0;
  const shown = rows?.filter((r) => kind(r) === mode) ?? null;

  const load = useCallback(() => {
    setFailed(false);
    api.calls().then(setRows).catch(() => setFailed(true));
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);
  // Phones show name, status and Open. The other columns are hidden below md.
  const cols = "grid-cols-[minmax(0,1fr)_72px_64px] md:min-w-[1020px] md:grid-cols-[minmax(160px,1.4fr)_110px_90px_120px_64px_64px_110px_60px_72px] max-md:[&>*:not(:nth-child(1),:nth-child(3),:nth-child(9))]:hidden";

  return (
    <div>
      <h1 className="t-display-m">Calls</h1>
      <p className="t-body mt-1 text-ink-2">Newest first. Live and test calls are kept apart.</p>
      <div className="mt-5 max-w-[460px]">
        <SegmentedControl label="Call type" value={mode} onChange={setMode}
          options={[{ value: "live", label: `Live ${liveCount}` }, { value: "test", label: `Test ${testCount}` }, ...(otherCount ? [{ value: "other" as const, label: `Unclassified ${otherCount}` }] : [])]} />
      </div>
      {mode === "other" && (
        <div role="status" className="t-small mt-4 rounded-lg bg-sunken px-4 py-2.5 text-ink-2">
          These calls were not matched to a call placed here. They are kept out of live results.
        </div>
      )}
      {mode === "test" && (
        <div role="status" className="t-small mt-4 flex items-center gap-2.5 rounded-lg border border-dashed border-accent bg-accent-soft px-4 py-2.5">
          <TestChip className="bg-surface" /> Test calls ring the team phone. They never count toward results.
        </div>
      )}
      <div className="mt-4 overflow-x-auto rounded-xl border border-line bg-surface">
        <div className={`t-label grid items-center gap-4 border-b border-line bg-sunken px-5 py-2.5 text-ink-3 ${cols}`}>
          <div>Candidate</div><div>Started</div><div>Status</div><div>Result</div><div>Agent</div><div>Judge</div><div>Verdict</div><div>Mode</div><div />
        </div>
        {(!rows && !failed) && Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="flex items-center gap-4 border-b border-line px-5 py-4"><Skeleton className="size-8 rounded-full" /><Skeleton className="h-4 w-48" /></div>
        ))}
        {failed && (
          <div className="px-6 py-14 text-center"><div className="t-heading">Could not load calls</div>
            <Button className="mt-3" onClick={load}>Try again</Button></div>
        )}
        {shown?.length === 0 && (
          <div className="px-6 py-14 text-center"><div className="t-heading">{mode === "test" ? "No test calls yet" : mode === "other" ? "No unclassified calls" : "No live calls yet"}</div>
            <p className="t-body mt-1 text-ink-3">{mode === "test" ? "Place a test call from the candidates list." : "Live calls show up here."}</p></div>
        )}
        {shown?.map((c) => {
          const out = c.outcome ? OUTCOME[c.outcome] : null;
          const verdict = c.recommendation ? VERDICT[c.recommendation] : null;
          const href = c.candidateId ? `/dashboard/candidates/${c.candidateId}?call=${c.id}` : null;
          return (
            <div key={c.id} className={`grid ${cols} items-center gap-4 border-b border-line px-5 py-3 last:border-0 ${mode === "test" ? "bg-accent-soft/25 hover:bg-accent-soft/40" : "hover:bg-[#fcfcfb]"}`}>
              <div className="flex min-w-0 items-center gap-3"><Avatar name={c.candidateName} size={32} />
                <div className="min-w-0">
                  {href ? <Link href={href} className="t-body-m block truncate hover:underline">{c.candidateName ?? "Unknown"}</Link> : <span className="t-body-m block truncate text-ink-2">{c.candidateName ?? "Unmatched call"}</span>}
                  <span className="t-small block text-ink-3 md:hidden">{when(c.createdAt)}</span>
                </div>
              </div>
              <div className="t-small text-ink-2">{when(c.createdAt)}</div>
              <div><Chip tone={STATUS[c.status].tone}>{STATUS[c.status].label}</Chip></div>
              <div>{out ? <Chip tone={out.tone}>{out.label}</Chip> : <span className="text-ink-3">-</span>}</div>
              <div className="t-body tabular-nums">{c.technical_score != null ? `${c.technical_score} / 5` : <span className="text-ink-3">-</span>}</div>
              <div className={`t-body tabular-nums ${c.needs_review ? "text-warn" : ""}`}>{c.judge_score != null ? `${c.judge_score} / 5` : <span className="text-ink-3">-</span>}</div>
              <div>{verdict ? <Chip tone={verdict.tone}>{verdict.label}</Chip> : <span className="text-ink-3">-</span>}</div>
              <div className="t-small text-ink-2">{isTest(c) ? <TestChip /> : c.mode === "live" ? "Live" : <Chip dot={false}>Unclassified</Chip>}</div>
              <div className="flex justify-end">
                {href && <Link href={href} className="t-body-m rounded-lg border border-line-strong bg-surface px-3.5 py-1.5 hover:bg-sunken">Open</Link>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
