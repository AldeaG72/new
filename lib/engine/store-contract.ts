import type { ReservationStore } from "./types";

export type ContractResult = { name: string; ok: boolean; detail: string };

/**
 * Behaviour every ReservationStore must have (spec B2 + acceptance criteria of module B).
 * Runs against MemoryReservationStore in unit tests and against Redis + Lua in the
 * production build, so both implementations are held to the same rules.
 */
export async function runStoreContract(store: ReservationStore, ns: string): Promise<ContractResult[]> {
  const results: ContractResult[] = [];
  const check = (name: string, ok: boolean, detail: string) => results.push({ name, ok, detail });
  const now = Date.now();
  const future = now + 8 * 60_000;
  let n = 0;
  const id = (p: string) => `${ns}-${p}-${++n}`;

  // 1) 500 simultaneous single-ticket reservations on 100 tickets → exactly 100 succeed.
  {
    const ev = id("ev");
    await store.initStock(ev, { ga: 100 });
    const attempts = await Promise.all(
      Array.from({ length: 500 }, (_, i) =>
        store.reserve({ eventId: ev, userId: `u${i}`, reservationId: id("r"), lines: [{ ticketTypeId: "ga", qty: 1 }], maxPerPerson: 4, expiresAt: future }),
      ),
    );
    const ok = attempts.filter((a) => a.ok).length;
    const soldOut = attempts.filter((a) => !a.ok && a.reason === "sold_out").length;
    const stock = (await store.getStock(ev, ["ga"])).ga;
    check("500 concurrent on 100 tickets", ok === 100 && soldOut === 400 && stock === 0, `ok=${ok} sold_out=${soldOut} final_stock=${stock}`);
  }

  // 2) Per-person limit counts every reservation of that person.
  {
    const ev = id("ev");
    await store.initStock(ev, { ga: 50 });
    const a = await store.reserve({ eventId: ev, userId: "same", reservationId: id("r"), lines: [{ ticketTypeId: "ga", qty: 3 }], maxPerPerson: 4, expiresAt: future });
    const b = await store.reserve({ eventId: ev, userId: "same", reservationId: id("r"), lines: [{ ticketTypeId: "ga", qty: 2 }], maxPerPerson: 4, expiresAt: future });
    const stock = (await store.getStock(ev, ["ga"])).ga;
    check("per-person limit", a.ok && !b.ok && b.reason === "limit" && stock === 47, `first=${a.ok} second=${b.ok ? "ok" : b.reason} stock=${stock}`);
  }

  // 3) Multi-line reservations are all-or-nothing.
  {
    const ev = id("ev");
    await store.initStock(ev, { ga: 10, vip: 1 });
    const r = await store.reserve({
      eventId: ev, userId: "u", reservationId: id("r"),
      lines: [{ ticketTypeId: "ga", qty: 2 }, { ticketTypeId: "vip", qty: 2 }], maxPerPerson: 4, expiresAt: future,
    });
    const s = await store.getStock(ev, ["ga", "vip"]);
    check("all-or-nothing", !r.ok && s.ga === 10 && s.vip === 1, `result=${r.ok ? "ok" : r.reason} ga=${s.ga} vip=${s.vip}`);
  }

  // 4) Release is idempotent and gives the person's quota back.
  {
    const ev = id("ev");
    await store.initStock(ev, { ga: 5 });
    const rid = id("r");
    await store.reserve({ eventId: ev, userId: "u", reservationId: rid, lines: [{ ticketTypeId: "ga", qty: 4 }], maxPerPerson: 4, expiresAt: future });
    const first = await store.release(ev, rid);
    const second = await store.release(ev, rid);
    const stock = (await store.getStock(ev, ["ga"])).ga;
    const again = await store.reserve({ eventId: ev, userId: "u", reservationId: id("r"), lines: [{ ticketTypeId: "ga", qty: 4 }], maxPerPerson: 4, expiresAt: future });
    check("release idempotent", first === 4 && second === 0 && stock === 5 && again.ok, `first=${first} second=${second} stock=${stock} re-reserve=${again.ok}`);
  }

  // 5) Confirm is idempotent; a paid reservation is never released back to stock.
  {
    const ev = id("ev");
    await store.initStock(ev, { ga: 5 });
    const rid = id("r");
    await store.reserve({ eventId: ev, userId: "u", reservationId: rid, lines: [{ ticketTypeId: "ga", qty: 2 }], maxPerPerson: 4, expiresAt: future });
    const c1 = await store.confirm(ev, rid);
    const c2 = await store.confirm(ev, rid);
    const rel = await store.release(ev, rid);
    const swept = await store.sweep(ev, future + 60_000, 50);
    const stock = (await store.getStock(ev, ["ga"])).ga;
    check("confirm idempotent, paid stays sold", c1 === 1 && c2 === 0 && rel === 0 && swept.length === 0 && stock === 3, `c1=${c1} c2=${c2} release=${rel} swept=${swept.length} stock=${stock}`);
  }

  // 6) Sweep releases only expired holds.
  {
    const ev = id("ev");
    await store.initStock(ev, { ga: 10 });
    const old = id("r");
    const fresh = id("r");
    await store.reserve({ eventId: ev, userId: "a", reservationId: old, lines: [{ ticketTypeId: "ga", qty: 3 }], maxPerPerson: 4, expiresAt: now - 1000 });
    await store.reserve({ eventId: ev, userId: "b", reservationId: fresh, lines: [{ ticketTypeId: "ga", qty: 2 }], maxPerPerson: 4, expiresAt: future });
    const swept = await store.sweep(ev, now, 50);
    const stock = (await store.getStock(ev, ["ga"])).ga;
    check("sweep releases expired only", swept.length === 1 && swept[0] === old && stock === 8, `swept=${swept.length} stock=${stock}`);
  }

  // 7) One payment extension only; init never overwrites live stock.
  {
    const ev = id("ev");
    await store.initStock(ev, { ga: 3 });
    const rid = id("r");
    await store.reserve({ eventId: ev, userId: "u", reservationId: rid, lines: [{ ticketTypeId: "ga", qty: 1 }], maxPerPerson: 4, expiresAt: future });
    const e1 = await store.extend(ev, rid, 120_000);
    const e2 = await store.extend(ev, rid, 120_000);
    const reinit = (await store.initStock(ev, { ga: 3 })).ga;
    check("single extension, init is NX", e1 === future + 120_000 && e2 === null && reinit === 2, `e1=${e1 ? "ok" : e1} e2=${e2} stock_after_reinit=${reinit}`);
  }

  return results;
}
