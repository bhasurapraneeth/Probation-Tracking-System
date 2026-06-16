import { Badge } from "@/components/ui/badge";
import { clsx } from "clsx";

type StatusConfig = {
  label: string;
  badge: string;
  dot: string;
};

const STATUS_CONFIG: Record<string, StatusConfig> = {
  // Employee statuses
  active:     { label: "Active",     badge: "bg-blue-50 text-blue-800 border-blue-200 hover:bg-blue-100",     dot: "bg-blue-500" },
  confirmed:  { label: "Confirmed",  badge: "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100", dot: "bg-emerald-500" },
  extended:   { label: "Extended",   badge: "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100",   dot: "bg-amber-500" },
  terminated: { label: "Terminated", badge: "bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100",     dot: "bg-rose-500" },
  // Task statuses
  pending:    { label: "Pending",    badge: "bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200", dot: "bg-slate-400" },
  submitted:  { label: "Submitted",  badge: "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100", dot: "bg-emerald-500" },
  overdue:    { label: "Overdue",    badge: "bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100",      dot: "bg-rose-500 animate-pulse" },
};

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const key = status.toLowerCase();
  const config = STATUS_CONFIG[key] ?? {
    label: status.replace("_", " "),
    badge: "bg-slate-100 text-slate-700 border-slate-200",
    dot: "bg-slate-400",
  };

  return (
    <Badge className={clsx("inline-flex items-center gap-1.5 font-semibold px-2.5 py-0.5 shadow-none border", config.badge, className)}>
      <span className={clsx("w-1.5 h-1.5 rounded-full shrink-0", config.dot)} />
      {config.label}
    </Badge>
  );
}
