import type { Metadata } from "next";
import type { ReactNode } from "react";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";
import { ToastProvider } from "@/components/ui/toast";

const description = "Screener calls applicants, asks technical questions in Hindi or English, and returns scored reports with quotes as evidence.";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: { default: "Screener - An AI interviewer for first-round screening", template: "%s - Screener" },
  description,
  icons: { icon: "/icon.svg" },
  openGraph: {
    type: "website", siteName: "Screener", title: "Screener - An AI interviewer for first-round screening", description,
    images: [{ url: "/screenshots/candidates.png", width: 2880, height: 1800, alt: "The Screener candidates list" }],
  },
  twitter: { card: "summary_large_image", title: "Screener", description, images: ["/screenshots/candidates.png"] },
};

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
