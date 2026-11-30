"use client";

import { useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { EventPeriodPicker, type PickerEvent } from "@/components/admin/event-period-picker";
import type { Selection } from "@/lib/admin/period";

/** The dashboard's event + period picker: the choice lives in the URL, the server recomputes. */
export function DashboardFilters({ events, value }: { events: PickerEvent[]; value: Selection }) {
  const router = useRouter();
  const path = usePathname();
  const [pending, start] = useTransition();
  const apply = (next: Selection) => {
    const q = new URLSearchParams();
    if (next.events.length) q.set("events", next.events.join(","));
    q.set("period", next.period.preset);
    if (next.period.preset === "custom") {
      if (next.period.from) q.set("from", next.period.from);
      if (next.period.to) q.set("to", next.period.to);
    }
    start(() => router.replace(`${path}?${q}`, { scroll: false }));
  };
  return (
    <div className="mb-5 flex flex-wrap items-center gap-3">
      <EventPeriodPicker events={events} value={value} onChange={apply} />
      {pending && <Loader2 className="size-5 animate-spin text-muted" aria-label="…" />}
    </div>
  );
}
