// Price waves (spec B2): rows with a non-null `wave` open in order — the next wave opens
// automatically when the current one sells out. Rows with `wave === null` (e.g. VIP) are
// independent. Pure TypeScript: shared by the server, the event page and the simulator.

export type WaveTicketType = {
  id: string;
  wave: number | null;
  quantity_total: number;
  quantity_sold: number;
};

export type WaveState = "active" | "locked" | "sold_out";

export function remaining(t: Pick<WaveTicketType, "quantity_total" | "quantity_sold">) {
  return Math.max(0, t.quantity_total - t.quantity_sold);
}

/** Wave number currently on sale, or null when every wave is sold out. */
export function currentWave(types: WaveTicketType[]): number | null {
  const waves = types.filter((t) => t.wave !== null).sort((a, b) => a.wave! - b.wave!);
  return waves.find((t) => remaining(t) > 0)?.wave ?? null;
}

/** State of every ticket type, keyed by id. */
export function waveStates(types: WaveTicketType[]): Record<string, WaveState> {
  const current = currentWave(types);
  const out: Record<string, WaveState> = {};
  for (const t of types) {
    if (remaining(t) === 0) out[t.id] = "sold_out";
    else if (t.wave === null || t.wave === current) out[t.id] = "active";
    else out[t.id] = "locked";
  }
  return out;
}

/** Types that can be bought right now. */
export function buyableTypes<T extends WaveTicketType>(types: T[]): T[] {
  const states = waveStates(types);
  return types.filter((t) => states[t.id] === "active");
}
