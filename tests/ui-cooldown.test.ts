import { describe, expect, it } from "vitest";
import { cooldownEnd, cooldownMessage, DEFAULT_COOLDOWN_SECONDS, remainingSeconds } from "@/lib/ui/cooldown";
import { errorSchema } from "@/lib/contract";

describe("judge cooldown", () => {
  it("parses retry_after_seconds from the 429 body", () => {
    const body = { error: { code: "judge_cooldown", message: "Wait", retry_after_seconds: 30 } };
    expect(errorSchema.parse(body).error.retry_after_seconds).toBe(30);
    expect(errorSchema.parse({ error: { code: "x", message: "y" } }).error.retry_after_seconds).toBeUndefined();
  });
  it("counts down in whole seconds and re-enables at zero", () => {
    const end = cooldownEnd(1000, 30);
    expect(end).toBe(31_000);
    expect(remainingSeconds(end, 1000)).toBe(30);
    expect(remainingSeconds(end, 30_001)).toBe(1);
    expect(remainingSeconds(end, 31_000)).toBe(0);
    expect(remainingSeconds(end, 99_000)).toBe(0);
  });
  it("falls back to the documented minute when the server sends no delay", () => {
    expect(cooldownEnd(0)).toBe(DEFAULT_COOLDOWN_SECONDS * 1000);
    expect(cooldownEnd(0, 0)).toBe(DEFAULT_COOLDOWN_SECONDS * 1000);
  });
  it("words the message with the seconds left", () => {
    expect(cooldownMessage(12)).toBe("This call was just scored. You can re-run it in 12 seconds.");
    expect(cooldownMessage(1)).toContain("1 second.");
  });
});
