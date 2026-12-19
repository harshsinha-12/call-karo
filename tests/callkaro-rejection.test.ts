import { afterEach, describe, expect, it, vi } from "vitest";
import { rejectionReason, startOutboundCall } from "../lib/callkaro";
import { plural } from "../lib/ui/format";

const config = { apiKey: "ck_test_secret_value", agentId: "agent-test" };
const dial = () => startOutboundCall(config, { to_number: "+10000000000", metadata: {} });

afterEach(() => vi.unstubAllGlobals());

describe("CallKaro refusal reason", () => {
  it.each(["message", "detail", "error"])("reads a short plain %s", (key) => {
    expect(rejectionReason({ [key]: "Add Compliances or Verify Phone Number" })).toBe("Add Compliances or Verify Phone Number");
  });

  it("reads a nested error message", () => {
    expect(rejectionReason({ error: { message: "Insufficient balance." } })).toBe("Insufficient balance.");
  });

  it.each([
    "Invalid key ck_test_secret_value",
    "Bad token sk-live-9f8e7d6c5b4a3210",
    "Number +91 98765 43210 is blocked",
    "See https://example.com/help",
    "Contact someone@example.com",
    '{"trace":"internal"}',
    "<html>Forbidden</html>",
    "a".repeat(121),
  ])("drops unsafe text %s", (message) => {
    expect(rejectionReason({ message }, [config.apiKey, config.agentId])).toBeNull();
  });

  it.each([null, "text", [], {}, { message: 4 }, { detail: [{ msg: "raw" }] }])("ignores body %j", (body) => {
    expect(rejectionReason(body)).toBeNull();
  });

  it("shows the reason for a 4xx and for an error status on a 200", async () => {
    for (const status of [400, 200]) {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ status: "error", message: "Verify Phone Number" }, { status })));
      await expect(dial()).rejects.toMatchObject({ rejected: true, message: "CallKaro rejected the request: Verify Phone Number" });
    }
  });

  it("keeps the unconfirmed copy for a 5xx", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ message: "Database down" }, { status: 500 })));
    await expect(dial()).rejects.toMatchObject({ rejected: false, message: expect.stringContaining("did not confirm") });
  });
});

describe("plural", () => {
  it("handles one and many", () => {
    expect([0, 1, 2].map((n) => plural(n, "applicant"))).toEqual(["0 applicants", "1 applicant", "2 applicants"]);
  });
});
