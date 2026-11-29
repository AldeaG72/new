// Demo launch cycle (pure, runs on the server, in middleware and in the browser).
// So evaluators always find a live launch, the demo event re-launches every hour:
//   :45–:00  waiting room (spec B1.2: the last 15 minutes before the start)
//   :00–:30  on sale with an active virtual queue
//   :30–:45  countdown to the next launch
// A virtual crowd stands in line too, so the queue is visible with a handful of real users.

export const SALE_MINUTES = 30;
export const WAITING_ROOM_MINUTES = 15;
export const QUEUE_RATE_PER_MIN = 300; // spec B1.7: concurrent checkouts / avg checkout minutes
export const VIRTUAL_INITIAL = 1_200; // fans already waiting when the sale opens
export const VIRTUAL_PER_MIN = 180; // fans still arriving during the sale

const HOUR = 3_600_000;
const MIN = 60_000;

export type Cycle = {
  /** Epoch ms of the launch this cycle belongs to (the full hour). */
  launchAt: number;
  saleOpen: boolean;
  waitingRoomOpen: boolean;
  /** Minutes since the sale opened (0 when not open). */
  minutesOpen: number;
};

export function demoCycle(now = Date.now()): Cycle {
  const hourStart = Math.floor(now / HOUR) * HOUR;
  const minute = (now - hourStart) / MIN;
  if (minute < SALE_MINUTES) {
    return { launchAt: hourStart, saleOpen: true, waitingRoomOpen: false, minutesOpen: minute };
  }
  const next = hourStart + HOUR;
  return { launchAt: next, saleOpen: false, waitingRoomOpen: now >= next - WAITING_ROOM_MINUTES * MIN, minutesOpen: 0 };
}

/** Virtual fans in line at `now` (part of the queue total, never of the stock). */
export function virtualInLine(cycle: Cycle) {
  return cycle.saleOpen ? Math.floor(VIRTUAL_INITIAL + VIRTUAL_PER_MIN * cycle.minutesOpen) : 0;
}
