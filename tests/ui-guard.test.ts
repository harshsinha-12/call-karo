import { describe, expect, it, vi } from "vitest";
import { onlyWhileMounted } from "@/lib/ui/guard";

describe("onlyWhileMounted", () => {
  it("closes while the originating form is mounted", () => {
    const close = vi.fn();
    onlyWhileMounted(() => true, close)();
    expect(close).toHaveBeenCalledTimes(1);
  });
  it("does nothing once that form is gone, so a late upload cannot close a newer draft", () => {
    const close = vi.fn();
    let mounted = true;
    const done = onlyWhileMounted(() => mounted, close);
    mounted = false;
    done();
    expect(close).not.toHaveBeenCalled();
  });
});
