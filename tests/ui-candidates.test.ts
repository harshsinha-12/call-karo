import { describe, expect, it } from "vitest";
import type { Candidate } from "@/lib/contract";
import { applyFilters, liveCall, rowAction, testCall } from "@/lib/ui/candidates";
import { clock, duration, maskPhone, sub } from "@/lib/ui/format";
import { initials } from "@/components/ui/avatar";

const base: Candidate = {
  id: "00000000-0000-4000-8000-000000000001", name: "Aarav Sample", phone: "+12025550100", college: "Example Institute",
  graduation_year: 2026, city: "Pune", github_url: null, linkedin_url: null, created_at: "2026-01-01T00:00:00.000Z",
  latestCall: null, priority: null,
};
const withCall = (id: string, over: Partial<NonNullable<Candidate["latestCall"]>>, extra: Partial<Candidate> = {}): Candidate => ({
  ...base, id, ...extra,
  latestCall: { id: `c-${id}`, status: "ended", created_at: "2026-01-02T00:00:00.000Z", outcome: "completed", technical_score: 4,
    judge_score: 4, recommendation: "shortlist", needs_review: false, ...over },
});

describe("row actions", () => {
  it("maps call state to the right action", () => {
    expect(rowAction(base)).toBe("call");
    expect(rowAction(withCall("a", {}))).toBe("report");
    expect(rowAction(withCall("b", { needs_review: true }))).toBe("review");
    expect(rowAction(withCall("c", { outcome: "wrong_number" }))).toBe("edit");
    expect(rowAction(withCall("d", { outcome: "callback_requested" }))).toBe("call");
  });
});

describe("filters and sort", () => {
  const list = [
    { ...base, id: "u1", name: "Zed Uncalled", college: "Alpha College" },
    withCall("i1", { technical_score: 2, judge_score: 2 }, { name: "Mid Score" }),
    withCall("i2", { technical_score: 5, judge_score: 3, needs_review: true }, { name: "High Score" }),
  ];
  it("filters by tab", () => {
    expect(applyFilters(list, "to_call", "", "recent").map((c) => c.id)).toEqual(["u1"]);
    expect(applyFilters(list, "interviewed", "", "score").map((c) => c.id)).toEqual(["i2", "i1"]);
    expect(applyFilters(list, "review", "", "recent").map((c) => c.id)).toEqual(["i2"]);
  });
  it("searches name and college, case-insensitively", () => {
    expect(applyFilters(list, "all", "alpha", "recent").map((c) => c.id)).toEqual(["u1"]);
    expect(applyFilters(list, "all", "HIGH", "recent").map((c) => c.id)).toEqual(["i2"]);
  });
  it("sorts by judge score first, then agent score", () => {
    expect(applyFilters(list, "interviewed", "", "score").map((c) => c.id)).toEqual(["i2", "i1"]);
  });
  it("sorts by priority when present", () => {
    const ranked = [{ ...list[0], priority: { score: 10, reasons: [] } }, { ...list[1], priority: { score: 90, reasons: [] } }];
    expect(applyFilters(ranked, "all", "", "priority")[0].id).toBe("i1");
  });
});

describe("formatters", () => {
  it("formats durations and clocks", () => {
    expect(duration(522)).toBe("8m 42s");
    expect(duration(15)).toBe("15s");
    expect(duration(null)).toBe("-");
    expect(clock(192)).toBe("03:12");
  });
  it("masks phones and builds the subtitle without empty parts", () => {
    expect(maskPhone("+919812345421")).toBe("+91••• ••421");
    expect(sub({ college: null, graduation_year: 2026, city: "Pune" })).toBe("2026 · Pune");
  });
  it("derives initials", () => {
    expect(initials("Aarav Sample Mehta")).toBe("AM");
    expect(initials(null)).toBe("?");
  });
});

describe("test call separation", () => {
  const call = (mode: "test" | "live") => ({ id: `c-${mode}`, mode, status: "ended" as const, created_at: "2026-01-02T00:00:00.000Z",
    outcome: "completed" as const, technical_score: 5, judge_score: 5, recommendation: "shortlist" as const, needs_review: false });
  it("never treats a test fallback in latestCall as a live call", () => {
    const c: Candidate = { ...base, latestCall: call("test"), latestLiveCall: null, latestTestCall: call("test") };
    expect(liveCall(c)).toBeNull();
    expect(testCall(c)?.mode).toBe("test");
    expect(rowAction(c)).toBe("call");
    expect(applyFilters([c], "interviewed", "", "recent")).toHaveLength(0);
    expect(applyFilters([c], "test", "", "recent")).toHaveLength(1);
  });
  it("falls back to latestCall.mode for older responses", () => {
    expect(liveCall({ ...base, latestCall: call("live") })?.mode).toBe("live");
    expect(testCall({ ...base, latestCall: call("live") })).toBeNull();
  });
});

import { safeNext } from "@/lib/ui/redirect";
describe("safeNext", () => {
  it("allows same-origin dashboard paths only", () => {
    expect(safeNext("/dashboard/candidates/abc?x=1")).toBe("/dashboard/candidates/abc?x=1");
    expect(safeNext("/dashboard")).toBe("/dashboard");
    for (const bad of ["https://evil.example/dashboard", "//evil.example", "/\\evil.example", "/api/candidates", "/dashboardx", "", null, undefined]) {
      expect(safeNext(bad)).toBe("/dashboard");
    }
  });
});

describe("unclassified calls", () => {
  it("never counts a mode null call as live", () => {
    const unclassified = { id: "c-null", mode: null, status: "ended" as const, created_at: "2026-01-02T00:00:00.000Z", outcome: "completed" as const,
      technical_score: 5, judge_score: null, recommendation: "shortlist" as const, needs_review: false };
    const c = { ...base, latestCall: unclassified as unknown as Candidate["latestCall"] };
    expect(liveCall(c)).toBeNull();
  });
});
