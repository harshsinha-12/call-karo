"use client";
import Link from "next/link";
import type { Candidate } from "@/lib/contract";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Chip, TestChip } from "@/components/ui/chip";
import { MiniBar } from "@/components/ui/meter";
import { Skeleton } from "@/components/ui/skeleton";
import { OUTCOME, VERDICT, sub } from "@/lib/ui/format";
import { liveCall, rowAction, testCall, type RowAction } from "@/lib/ui/candidates";

const ACTION_LABEL: Record<RowAction, string> = { call: "Call", report: "Report", review: "Review", edit: "Edit" };

type Props = {
  rows: Candidate[]; loading: boolean; error: string | null; onRetry: () => void;
  showPriority: boolean; showJudge: boolean; hasFilter: boolean; onClear: () => void;
  onCall?: (c: Candidate) => void; onEdit?: (c: Candidate) => void; view?: "live" | "test";
};

function columns(showPriority: boolean, showJudge: boolean) {
  const cols: [string, number][] = [["minmax(180px,1.7fr)", 180], ...(showPriority ? [["120px", 120] as [string, number]] : []),
    ["minmax(130px,1fr)", 130], ["70px", 70], ...(showJudge ? [["70px", 70] as [string, number]] : []), ["112px", 112], ["96px", 96]];
  return { template: cols.map(([t]) => t).join(" "), min: cols.reduce((n, [, w]) => n + w + 16, 40 - 16) };
}

export function CandidateTable({ rows, loading, error, onRetry, showPriority, showJudge, hasFilter, onClear, onCall, onEdit, view = "live" }: Props) {
  const { template: cols, min } = columns(showPriority, showJudge);
  const head = ["Candidate", showPriority && "Priority", "Call result", "Agent", showJudge && "Judge", "Verdict", ""].filter((h) => h !== false);

  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-surface">
    <div role="table" aria-label="Candidates" style={{ "--table-min": `${min}px` } as React.CSSProperties} className="md:min-w-[var(--table-min)]">
      <div role="row" style={{ gridTemplateColumns: cols }} className="t-label hidden items-center gap-4 border-b border-line bg-sunken px-5 py-2.5 text-ink-3 md:grid">
        {head.map((h, i) => <div role="columnheader" key={i} className={h === "" ? "sr-only" : ""}>{h || "Action"}</div>)}
      </div>

      {loading && Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="flex items-center gap-4 border-b border-line px-5 py-[18px] last:border-0">
          <Skeleton className="size-9 rounded-full" />
          <div className="flex-1 space-y-2"><Skeleton className="h-3.5 w-40" /><Skeleton className="h-3 w-56" /></div>
          <Skeleton className="hidden h-6 w-24 rounded-full md:block" />
          <Skeleton className="h-[42px] w-20 rounded-lg" />
        </div>
      ))}

      {error && !loading && (
        <Empty title="Could not load candidates" body={error}>
          <Button onClick={onRetry}>Try again</Button>
        </Empty>
      )}

      {!loading && !error && rows.length === 0 && (
        hasFilter
          ? <Empty title="No matches" body="Try another filter or search."><Button onClick={onClear}>Clear filters</Button></Empty>
          : <Empty title="No applicants yet" body="Add an applicant to start screening." />
      )}

      {!loading && !error && rows.map((c) => {
        const isTestView = view === "test";
        const test = testCall(c);
        // A test result only stands in for the live columns as a tinted, labelled cell. It never fills scores or verdicts.
        const lc = isTestView ? test : liveCall(c);
        const testOnly = !isTestView && !lc && !!test;
        const action = isTestView ? "report" : rowAction(c);
        const tinted = isTestView || testOnly;
        const tintCall = isTestView ? test : testOnly ? test : null;
        const outcome = lc?.outcome ? OUTCOME[lc.outcome] : null;
        const verdict = lc?.recommendation ? VERDICT[lc.recommendation] : null;
        const missingCollege = !c.college;
        const differs = lc?.needs_review;
        return (
          <div role="row" key={c.id} style={{ gridTemplateColumns: cols }}
            className={`group grid items-center gap-4 border-b border-line px-5 py-3 transition-colors last:border-0 max-md:!grid-cols-[1fr_auto] ${isTestView ? "bg-accent-soft/25 hover:bg-accent-soft/40" : "hover:bg-[#fcfcfb]"}`}>
            <div role="cell" className="flex min-w-0 items-center gap-3">
              <Avatar name={c.name} />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Link href={`/dashboard/candidates/${c.id}`} className="t-body-m block truncate hover:underline">{c.name ?? "Unnamed applicant"}</Link>
                  {test && !isTestView && !testOnly && <TestChip className="!px-2 !py-0 text-[11px] leading-[16px]" />}
                </div>
                <div className="t-small truncate text-ink-3">
                  {missingCollege && <><span className="text-warn">College not on file</span>{(c.graduation_year || c.city) && " · "}</>}
                  {missingCollege
                    ? [c.graduation_year, c.city].filter(Boolean).join(" · ")
                    : sub(c)}
                </div>
              </div>
            </div>
            {showPriority && (
              <div role="cell" className="hidden items-center gap-3 md:flex">
                {c.priority ? (<><MiniBar value={c.priority.score} /><span className="t-body tabular-nums">{c.priority.score}</span></>) : <Dash />}
              </div>
            )}
            <div role="cell" className="hidden md:block">
              {tinted ? (
                <span className="inline-flex items-center gap-2 rounded-lg bg-accent-soft px-2 py-1">
                  <TestChip className="bg-surface !py-0 text-[11px] leading-[16px]" />
                  <span className="t-small-m text-ink">{tintCall?.outcome ? OUTCOME[tintCall.outcome]?.label : tintCall?.status === "failed" ? "Failed" : "Calling"}</span>
                </span>
              ) : outcome
                ? <Chip tone={outcome.tone}>{lc?.outcome === "callback_requested" ? "Callback" : outcome.label}</Chip>
                : lc ? <Chip>{lc.status === "failed" ? "Failed" : "Calling"}</Chip> : <Chip>Not called</Chip>}
            </div>
            <div role="cell" className="t-body hidden tabular-nums md:block">{lc?.technical_score != null ? `${lc.technical_score} / 5` : <Dash />}</div>
            {showJudge && (
              <div role="cell" className={`t-body hidden tabular-nums md:block ${differs ? "text-warn" : ""}`}>
                {lc?.judge_score != null ? (
                  <span className="inline-flex items-center gap-1.5">{lc.judge_score} / 5
                    {differs && <span className="size-1.5 rounded-full bg-warn" title="Differs from the agent" />}</span>
                ) : <Dash />}
              </div>
            )}
            <div role="cell" className="hidden md:block">{verdict ? <Chip tone={verdict.tone}>{verdict.label}</Chip> : <Dash />}</div>
            <div role="cell" className="flex justify-end">
              {action === "call" ? (
                <Button variant="primary" onClick={() => onCall?.(c)} data-action="call" data-id={c.id}>Call</Button>
              ) : action === "edit" ? (
                <Button onClick={() => onEdit?.(c)}>Edit</Button>
              ) : (
                <Link href={`/dashboard/candidates/${c.id}`} className="t-body-m inline-flex items-center rounded-lg border border-line-strong bg-surface px-[18px] py-2.5 hover:bg-sunken">
                  {ACTION_LABEL[action]}
                </Link>
              )}
            </div>
          </div>
        );
      })}
    </div>
    </div>
  );
}

const Dash = () => <span className="t-body text-ink-3" aria-label="None">-</span>;

function Empty({ title, body, children }: { title: string; body: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-1 px-6 py-14 text-center">
      <div className="t-heading">{title}</div>
      <div className="t-body mb-3 text-ink-3">{body}</div>
      {children}
    </div>
  );
}