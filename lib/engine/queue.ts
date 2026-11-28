// Virtual queue math (spec B1). The admitted position is computed lazily on every request —
// there is no background process: admitted = min(total, base + rate × minutes since base time).

export type QueueStatus = "pre" | "open" | "paused" | "closed";

export type QueueState = {
  status: QueueStatus;
  ratePerMin: number;
  /** Admitted position when the rate last changed (or the queue opened). */
  base: number;
  /** Epoch ms of that change. */
  baseAt: number;
  /** People in line (highest position handed out). */
  total: number;
};

export function admittedUpTo(state: QueueState, now: number): number {
  if (state.status === "pre") return 0;
  if (state.status !== "open") return Math.min(state.total, state.base);
  const minutes = Math.max(0, now - state.baseAt) / 60_000;
  return Math.min(state.total, Math.floor(state.base + state.ratePerMin * minutes));
}

/** Changing the rate re-bases the formula so already-admitted people stay admitted. */
export function withRate(state: QueueState, ratePerMin: number, now: number): QueueState {
  return { ...state, base: admittedUpTo(state, now), baseAt: now, ratePerMin };
}

export function position(state: QueueState, myPosition: number, now: number) {
  const admitted = admittedUpTo(state, now);
  const ahead = Math.max(0, myPosition - admitted - 1);
  const etaSeconds = state.status === "open" && state.ratePerMin > 0 ? Math.ceil((ahead / state.ratePerMin) * 60) : null;
  return { admitted: myPosition <= admitted, ahead, etaSeconds, admittedUpTo: admitted };
}

/** Fisher–Yates with an injected RNG: everyone in the pre-launch room gets a random position. */
export function shuffle<T>(items: T[], random: () => number = Math.random): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Spec B1.7: rate = concurrent checkouts supported / average checkout duration (minutes). */
export function recommendedRate(concurrentCheckouts: number, avgCheckoutMinutes: number) {
  return Math.max(1, Math.floor(concurrentCheckouts / Math.max(0.5, avgCheckoutMinutes)));
}
