import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { DataProvider } from "@/components/data-provider";

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <DataProvider>
      <AppShell>{children}</AppShell>
    </DataProvider>
  );
}
