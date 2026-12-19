import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { WORDMARK } from "@/components/logo";

export const alt = "Screener: an AI interviewer for first-round screening";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const font = (name: string) => readFile(join(process.cwd(), "node_modules/geist/dist/fonts/geist-sans", name));

// Static, brand-only artwork. Never put applicant data here: this image is public.
export default async function Image() {
  const [regular, semibold] = await Promise.all([font("Geist-Regular.ttf"), font("Geist-SemiBold.ttf")]);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 80, background: "#fafaf9", color: "#141414", fontFamily: "Geist" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          <svg width="72" height="72" viewBox="0 0 32 32">
            <rect width="32" height="32" rx="9" fill="#E5566D" />
            <rect x="8" y="12" width="4" height="8" rx="2" fill="#fff" />
            <rect x="14" y="7" width="4" height="18" rx="2" fill="#fff" />
            <rect x="20" y="10" width="4" height="12" rx="2" fill="#fff" />
          </svg>
          <svg width={(48 * WORDMARK.width) / WORDMARK.height} height="48" viewBox={WORDMARK.viewBox}>
            <path d={WORDMARK.d} fill="#141414" />
          </svg>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", maxWidth: 940, fontSize: 80, fontWeight: 600, lineHeight: 1.08, letterSpacing: "-0.035em" }}>
            Screen every applicant, in Hindi and English.
          </div>
          <div style={{ display: "flex", marginTop: 32, fontSize: 32, color: "#57534e" }}>
            {"An AI interviewer for first-round screening.".replaceAll(" ", "\u00a0")}
          </div>
        </div>
      </div>
    ),
    { ...size, fonts: [{ name: "Geist", data: regular, weight: 400 }, { name: "Geist", data: semibold, weight: 600 }] },
  );
}
