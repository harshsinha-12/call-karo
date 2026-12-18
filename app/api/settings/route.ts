import { e164Schema, type SettingsResponse } from "@/lib/contract";
import { featureFlags } from "@/lib/env";
import { json } from "@/lib/http";

export function GET() {
  const phone = e164Schema.safeParse(process.env.TEST_PHONE_NUMBER);
  return json<SettingsResponse>({
    flags: featureFlags(),
    testPhoneMasked: phone.success ? `•••• ${phone.data.slice(-Math.min(4, phone.data.length - 2))}` : null,
  });
}
