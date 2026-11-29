import { describe, expect, it } from "vitest";
import { DEFAULT_PARAMS, Simulation, type SimParams } from "./simulate";

function run(p: Partial<SimParams>) {
  const sim = new Simulation({ ...DEFAULT_PARAMS, ...p });
  let last = sim.snapshot();
  let peak = 0;
  let botsBlocked = 0;
  while (sim.step()) {
    const s = sim.snapshot();
    peak = Math.max(peak, s.loadPct);
    if (!s.invariantOk) throw new Error(`invariant broken at t=${s.t}`);
    last = s;
    botsBlocked = s.botsBlocked;
  }
  return { last: { ...last, ...sim.snapshot() }, peak, botsBlocked };
}

describe("launch simulator (acceptance criteria C)", () => {
  it("100k people: sells out, no double sales, sold + stock + holds = tickets", () => {
    const { last } = run({});
    const stock = last.stockByWave.reduce((a, b) => a + b, 0);
    expect(last.doubleSales).toBe(0);
    expect(last.sold + stock + last.heldNow).toBe(DEFAULT_PARAMS.tickets);
    expect(last.sold).toBe(DEFAULT_PARAMS.tickets);
  }, 60_000);

  it("queue ON keeps load under capacity; queue OFF takes the site down", () => {
    const on = run({ people: 30_000, tickets: 8_000 });
    const off = run({ people: 30_000, tickets: 8_000, queueOn: false });
    expect(on.last.downSeconds).toBe(0);
    expect(off.last.downSeconds).toBeGreaterThan(0);
  }, 60_000);

  it("anti-bot ON blocks most bots and they get far fewer tickets", () => {
    const on = run({ people: 30_000, tickets: 8_000 });
    const off = run({ people: 30_000, tickets: 8_000, antiBotOn: false });
    expect(on.last.botsBlocked).toBeGreaterThan(on.last.botsPassed * 3);
    expect(off.last.ticketsToBots).toBeGreaterThan(on.last.ticketsToBots * 2);
  }, 60_000);
});
