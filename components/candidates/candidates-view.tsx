"use client";
import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { useData } from "@/components/data-provider";
import { Button } from "@/components/ui/button";
import { StatCard } from "@/components/ui/stat-card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/components/ui/cn";
import { applyFilters, hasTest, isInterviewed, liveCall, isToCall, needsReview, type Filter, type Sort } from "@/lib/ui/candidates";
import { ModeBanner } from "@/components/mode-banner";
import type { Candidate } from "@/lib/contract";
import { AddApplicantDialog } from "./add-applicant-dialog";
import { CallDialog } from "@/components/call/call-dialog";
import { CallTopDialog } from "@/components/call/call-top-dialog";
import { CandidateTable } from "./candidate-table";
import { plural } from "@/lib/ui/format";

export function CandidatesView() {
  const { candidates, settings, error, refresh } = useData();
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [sortChoice, setSort] = useState<Sort | null>(null);
  const [adding, setAdding] = useState(false);
  const [topOpen, setTopOpen] = useState(false);
  const [editFor, setEditFor] = useState<Candidate | null>(null);
  const [callFor, setCallFor] = useState<Candidate | null>(null);

  // Returning to the list always revalidates, so finished calls never show as Calling.
  useEffect(() => { void refresh(); }, [refresh]);

  const judge = settings?.flags.judge ?? false;
  const enrichment = !!settings && (settings.flags.enrichment || settings.flags.demo);
  const sort: Sort = sortChoice ?? (enrichment ? "priority" : "recent");

  const all = useMemo(() => candidates ?? [], [candidates]);
  const counts = useMemo(() => ({
    all: all.length, to_call: all.filter(isToCall).length,
    interviewed: all.filter(isInterviewed).length, review: all.filter(needsReview).length, test: all.filter(hasTest).length,
  }), [all]);
  const rows = useMemo(() => applyFilters(all, filter, query, sort), [all, filter, query, sort]);
  const shortlisted = all.filter((c) => liveCall(c)?.recommendation === "shortlist").length;
  const pct = all.length ? Math.round((counts.interviewed / all.length) * 100) : 0;

  const filters: { id: Filter; label: string }[] = [
    { id: "all", label: "All" }, { id: "to_call", label: "To call" }, { id: "interviewed", label: "Interviewed" },
    ...(judge ? [{ id: "review" as Filter, label: "Needs review" }] : []),
    ...(counts.test ? [{ id: "test" as Filter, label: "Test calls" }] : []),
  ];

  return (
    <div>
      <ModeBanner />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="t-display-m">Candidates</h1>
          <p className="t-body mt-1 text-ink-2">SDE role · Round 1 screening · {candidates ? plural(all.length, "applicant") : "Loading"}</p>
        </div>
        <div className="flex gap-3">
          <Button variant="secondary" onClick={() => setAdding(true)}>Add applicant</Button>
          <Button variant="primary" onClick={() => setTopOpen(true)} disabled={!counts.to_call}>Call top 3</Button>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-4 xl:grid-cols-4">
        {candidates ? (<>
          <StatCard label={all.length === 1 ? "Applicant" : "Applicants"} value={all.length} note="in this round" />
          <StatCard label="Interviewed" value={counts.interviewed} note={`${pct}% of ${all.length === 1 ? "applicant" : "applicants"}`} />
          <StatCard label="Shortlisted" value={shortlisted} note="by the agent" />
          {judge
            ? <StatCard label="Needs review" value={counts.review} note="agent and judge differ" tone={counts.review ? "accent" : undefined} />
            : <StatCard label="To call" value={counts.to_call} note="not reached yet" />}
        </>) : [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[123px] rounded-xl" />)}
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Filter candidates" className="flex flex-wrap items-center gap-1.5">
          {filters.map(({ id, label }) => {
            const on = filter === id;
            return (
              <button key={id} type="button" aria-pressed={on} onClick={() => setFilter(id)}
                className={cn("t-small-m flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3.5 transition-colors",
                  id === "test" && "border border-dashed border-accent",
                  on ? (id === "test" ? "bg-accent text-white" : "bg-ink text-white") : id === "test" ? "bg-accent-soft text-accent" : "text-ink-2 hover:bg-sunken")}>
                {label}
                <span className={cn("font-normal", on ? "text-white/70" : "text-ink-3")}>{candidates ? counts[id] : ""}</span>
              </button>
            );
          })}
        </div>
        <div className="flex w-full gap-2 sm:w-auto">
          <label className="relative block min-w-0 flex-1">
            <span className="sr-only">Search candidates</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-ink-3" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name or college"
              className="t-body h-9 w-full sm:w-[240px] rounded-lg border border-line-strong bg-surface pl-9 pr-3 placeholder:text-ink-3 focus:border-ink focus:outline-none" />
          </label>
          <label className="relative block">
            <span className="sr-only">Sort by</span>
            <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}
              className="t-body-m h-9 cursor-pointer appearance-none rounded-lg border border-line-strong bg-surface pl-3 pr-9 focus:border-ink focus:outline-none">
              {enrichment && <option value="priority">Sort: Priority</option>}
              <option value="score">Sort: Score</option>
              <option value="recent">Sort: Recent</option>
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-3.5 -translate-y-1/2 text-ink-2" />
          </label>
        </div>
      </div>

      <div className="mt-4">
        <CandidateTable rows={rows} loading={!candidates && !error} error={error} onRetry={refresh}
          onCall={setCallFor} onEdit={setEditFor} showPriority={enrichment} showJudge={judge} view={filter === "test" ? "test" : "live"} hasFilter={filter !== "all" || query.trim() !== ""}
          onClear={() => { setFilter("all"); setQuery(""); }} />
      </div>
      <AddApplicantDialog open={adding} onClose={() => setAdding(false)} />
      <AddApplicantDialog key={editFor?.id} open={!!editFor} candidate={editFor} onClose={() => setEditFor(null)} />
      <CallTopDialog open={topOpen} onClose={() => setTopOpen(false)} />
      <CallDialog open={!!callFor} candidate={callFor} onClose={() => setCallFor(null)} onPlaced={refresh} />
    </div>
  );
}
