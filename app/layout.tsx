import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";
import { ToastProvider } from "@/components/ui/toast";

const title = "Screener - An AI interviewer for first-round screening";
const description = "An AI interviewer calls each applicant in Hindi or English and hands HR a scored shortlist with the evidence.";

// Pages set only title and description. Next copies them into Open Graph and Twitter tags,
// and app/opengraph-image.tsx supplies the image for both.
export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://call-karo-nu.vercel.app"),
  title: { default: title, template: "%s - Screener" },
  description,
  applicationName: "Screener",
  openGraph: { type: "website", siteName: "Screener", locale: "en_IN" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { themeColor: "#fafaf9" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body>
        <ToastProvider>
          {children}
        </ToastProvider>
      </body>
    </html>
  );
}
