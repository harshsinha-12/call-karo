import { Card, CardLabel } from "./card";
import { cn } from "./cn";

export function StatCard({ label, value, note, tone }: { label: string; value: string | number; note: string; tone?: "accent" }) {
  return (
    <Card className="px-[18px] pb-[18px] pt-[18px]">
      <CardLabel>{label}</CardLabel>
      <div className={cn("t-number-l mt-2.5", tone === "accent" && "text-accent")}>{value}</div>
      <div className="t-small mt-3 text-ink-3">{note}</div>
    </Card>
  );
}
