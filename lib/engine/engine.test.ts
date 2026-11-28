import { describe, expect, it } from "vitest";
import { MemoryReservationStore } from "./memory-store";
import { admittedUpTo, position, shuffle, withRate, type QueueState } from "./queue";
import { normalizeLines, reserveTickets } from "./reservations";
import { runStoreContract } from "./store-contract";
import { buyableTypes, currentWave, waveStates } from "./waves";

describe("reservation store contract (memory)", async () => {
  const results = await runStoreContract(new MemoryReservationStore(), "t");
  for (const r of results) {
    it(r.name, () => expect(r.ok, r.detail).toBe(true));
  }
});

describe("reserveTickets", () => {
  const base = { eventId: "e", userId: "u", maxPerOrder: 4, buyableTypeIds: ["w1"], now: 1_000 };

  it("rejects types that are not on sale (locked waves)", async () => {
    const store = new MemoryReservationStore();
    await store.initStock("e", { w1: 10, w2: 10 });
    const r = await reserveTickets(store, { ...base, reservationId: "r1", lines: [{ ticketTypeId: "w2", qty: 1 }] });
    expect(r).toMatchObject({ ok: false, reason: "invalid" });
  });

  it("enforces max per order and merges duplicate lines", async () => {
    const store = new MemoryReservationStore();
    await store.initStock("e", { w1: 10 });
    expect(normalizeLines([{ ticketTypeId: "w1", qty: 2 }, { ticketTypeId: "w1", qty: 3 }])).toEqual([{ ticketTypeId: "w1", qty: 5 }]);
    const r = await reserveTickets(store, { ...base, reservationId: "r1", lines: [{ ticketTypeId: "w1", qty: 2 }, { ticketTypeId: "w1", qty: 3 }] });
    expect(r).toMatchObject({ ok: false, reason: "invalid" });
  });

  it("sweeps expired holds before reserving (stock comes back without a cron)", async () => {
    const store = new MemoryReservationStore();
    await store.initStock("e", { w1: 1 });
    const first = await reserveTickets(store, { ...base, userId: "a", reservationId: "r1", lines: [{ ticketTypeId: "w1", qty: 1 }], holdMs: 100 });
    expect(first.ok).toBe(true);
    const tooEarly = await reserveTickets(store, { ...base, userId: "b", reservationId: "r2", lines: [{ ticketTypeId: "w1", qty: 1 }], now: 1_050 });
    expect(tooEarly).toMatchObject({ ok: false, reason: "sold_out" });
    const later = await reserveTickets(store, { ...base, userId: "b", reservationId: "r3", lines: [{ ticketTypeId: "w1", qty: 1 }], now: 1_200 });
    expect(later.ok).toBe(true);
  });
});

describe("waves", () => {
  const types = [
    { id: "eb", wave: 0, quantity_total: 10, quantity_sold: 10 },
    { id: "w1", wave: 1, quantity_total: 10, quantity_sold: 4 },
    { id: "w2", wave: 2, quantity_total: 10, quantity_sold: 0 },
    { id: "vip", wave: null, quantity_total: 5, quantity_sold: 0 },
  ];
  it("opens the first wave with stock; later waves stay locked; VIP independent", () => {
    expect(currentWave(types)).toBe(1);
    expect(waveStates(types)).toEqual({ eb: "sold_out", w1: "active", w2: "locked", vip: "active" });
    expect(buyableTypes(types).map((t) => t.id)).toEqual(["w1", "vip"]);
  });
  it("next wave opens automatically when the current one sells out", () => {
    const next = types.map((t) => (t.id === "w1" ? { ...t, quantity_sold: 10 } : t));
    expect(currentWave(next)).toBe(2);
  });
});

describe("queue", () => {
  const open: QueueState = { status: "open", ratePerMin: 600, base: 0, baseAt: 0, total: 5000 };
  it("admits lazily at the configured rate, capped at the line length", () => {
    expect(admittedUpTo(open, 60_000)).toBe(600);
    expect(admittedUpTo(open, 60 * 60_000)).toBe(5000);
    expect(admittedUpTo({ ...open, status: "pre" }, 60_000)).toBe(0);
  });
  it("changing the rate keeps already admitted people admitted", () => {
    const changed = withRate(open, 100, 60_000);
    expect(admittedUpTo(changed, 60_000)).toBe(600);
    expect(admittedUpTo(changed, 120_000)).toBe(700);
  });
  it("estimates the wait from people ahead / rate", () => {
    expect(position(open, 1201, 60_000)).toMatchObject({ admitted: false, ahead: 600, etaSeconds: 60 });
  });
  it("shuffle is a permutation", () => {
    const s = shuffle([1, 2, 3, 4, 5], () => 0.42);
    expect([...s].sort()).toEqual([1, 2, 3, 4, 5]);
  });
});
