// Launch simulator (spec module C). Runs in a Web Worker with virtual users, but the rules are
// the real ones: reservations go through MemoryReservationStore (same semantics as the Redis
// Lua scripts), waves through lib/engine/waves, admission through lib/engine/queue.
import { MemoryReservationStore } from "../engine/memory-store";
import { admittedUpTo, type QueueState } from "../engine/queue";
import { buyableTypes } from "../engine/waves";

export type SimParams = {
  people: number; // humans + bots arriving at the launch
  tickets: number; // split over 3 waves
  botPct: number; // 0..50
  ratePerMin: number; // queue admission rate
  payFailPct: number; // first-attempt payment failures
  holdMin: number; // reservation length
  capacity: number; // server requests per second
  queueOn: boolean;
  antiBotOn: boolean;
  seed: number;
};

export const DEFAULT_PARAMS: SimParams = {
  people: 100_000,
  tickets: 25_000,
  botPct: 20,
  ratePerMin: 4_000,
  payFailPct: 8,
  holdMin: 8,
  capacity: 2_000,
  queueOn: true,
  antiBotOn: true,
  seed: 42,
};

export type SimPoint = { t: number; inQueue: number; admitted: number; sold: number; load: number; capacity: number };
export type SimLog = { t: number; key: string; values?: Record<string, number | string> };

export type SimSnapshot = {
  t: number;
  done: boolean;
  arrived: number;
  inQueue: number;
  admitted: number;
  inCheckout: number;
  sold: number;
  stockByWave: number[];
  ticketsInitial: number;
  heldNow: number;
  botsBlocked: number;
  botsPassed: number;
  ticketsToBots: number;
  paymentsFailed: number;
  paymentsRecovered: number;
  paymentsLost: number;
  doubleSales: number;
  loadPct: number;
  peakLoadPct: number;
  errors: number;
  downSeconds: number;
  siteDown: boolean;
  waitlisted: number;
  gaveUp: number;
  soldOutAt: number | null;
  waitlistOffers: number;
  series: SimPoint[];
  logs: SimLog[];
  invariantOk: boolean;
};

const EVENT = "sim-event";
const WAVES = [
  { id: "w0", wave: 0, share: 0.3 },
  { id: "w1", wave: 1, share: 0.35 },
  { id: "w2", wave: 2, share: 0.35 },
];

// Agent states
const WAITING = 1, TRYING = 2, CHECKOUT = 3, BOUGHT = 4, GAVE_UP = 5, BLOCKED = 6, WAITLIST = 7;

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Simulation {
  readonly p: SimParams;
  private rnd: () => number;
  private store = new MemoryReservationStore();
  private n: number;
  private isBot: Uint8Array;
  private state: Uint8Array;
  private want: Uint8Array;
  private payTries: Uint8Array;
  private failSince: Float64Array; // queue-off: first error second
  private resId: (string | null)[];
  private resQty: Uint8Array;
  private arrivalsAt = new Map<number, number[]>();
  private actionsAt = new Map<number, number[]>(); // checkout completion / payment retries
  private pool: number[] = []; // launch wave: random positions among themselves
  private line: number[] = []; // later arrivals, FIFO
  private lineHead = 0;
  private trying = new Set<number>();
  private t = 0;
  private admittedCount = 0;
  private allowance = 0;
  private heldTickets = 0;
  private seq = 0;
  private waveDone = [false, false, false];
  private overloadStreak = 0;
  private waitlist: number[] = [];
  private pendingOffers = 0;
  private lastOfferLog = -30;
  s: Omit<SimSnapshot, "series" | "logs" | "done" | "t" | "stockByWave" | "inQueue" | "inCheckout" | "heldNow" | "invariantOk" | "admitted" | "siteDown">;
  private series: SimPoint[] = [];
  private logs: SimLog[] = [];
  private siteDown = false;
  private done = false;

  constructor(params: SimParams) {
    this.p = params;
    this.rnd = mulberry32(params.seed);
    this.n = params.people;
    this.isBot = new Uint8Array(this.n);
    this.state = new Uint8Array(this.n);
    this.want = new Uint8Array(this.n);
    this.payTries = new Uint8Array(this.n);
    this.failSince = new Float64Array(this.n).fill(-1);
    this.resId = new Array(this.n).fill(null);
    this.resQty = new Uint8Array(this.n);
    this.s = {
      arrived: 0, sold: 0, ticketsInitial: params.tickets, botsBlocked: 0, botsPassed: 0, ticketsToBots: 0,
      paymentsFailed: 0, paymentsRecovered: 0, paymentsLost: 0, doubleSales: 0, loadPct: 0, peakLoadPct: 0,
      errors: 0, downSeconds: 0, waitlisted: 0, gaveUp: 0, soldOutAt: null, waitlistOffers: 0,
    };

    // Stock on 3 price waves (the next wave opens automatically when the current one sells out).
    const stock: Record<string, number> = {};
    let left = params.tickets;
    WAVES.forEach((w, i) => {
      stock[w.id] = i === WAVES.length - 1 ? left : Math.round(params.tickets * w.share);
      left -= stock[w.id];
    });
    this.store.initStockSync(EVENT, stock);

    // Arrivals: bots all in the first second; 60% of humans in the first 30 s, the rest spread
    // over the following minutes. Each human wants 1–4 tickets (avg 2), bots always the maximum.
    const bots = Math.round((this.n * params.botPct) / 100);
    for (let i = 0; i < this.n; i++) {
      const bot = i < bots;
      this.isBot[i] = bot ? 1 : 0;
      const r = this.rnd();
      this.want[i] = bot ? 4 : r < 0.35 ? 1 : r < 0.75 ? 2 : r < 0.88 ? 3 : 4;
      const at = bot ? 0 : this.rnd() < 0.6 ? Math.floor(this.rnd() * 30) : 30 + Math.floor(-Math.log(1 - this.rnd()) * 150);
      const list = this.arrivalsAt.get(at) ?? [];
      list.push(i);
      this.arrivalsAt.set(at, list);
    }
  }

  private log(key: string, values?: SimLog["values"]) {
    this.logs.push({ t: this.t, key, values });
  }

  private stockByWave() {
    return WAVES.map((w) => this.store.stockSync(EVENT, w.id));
  }

  private buyableWave(): string | null {
    const stock = this.stockByWave();
    const types = WAVES.map((w, i) => ({ id: w.id, wave: w.wave, quantity_total: 1, quantity_sold: stock[i] > 0 ? 0 : 1 }));
    return buyableTypes(types)[0]?.id ?? null;
  }

  private totalStock() {
    return this.stockByWave().reduce((a, b) => a + b, 0);
  }

  private schedule(at: number, i: number) {
    const list = this.actionsAt.get(at) ?? [];
    list.push(i);
    this.actionsAt.set(at, list);
  }

  /** One attempt to reserve; true when the agent leaves the "trying" state. */
  private tryReserve(i: number): boolean {
    const wave = this.buyableWave();
    if (!wave) {
      this.state[i] = WAITLIST;
      this.s.waitlisted++;
      return true;
    }
    const qty = Math.max(1, Math.min(this.want[i], this.store.stockSync(EVENT, wave)));
    const id = `r${++this.seq}`;
    const nowMs = this.t * 1000;
    const r = this.store.reserveSync({
      eventId: EVENT,
      userId: `u${i}`,
      reservationId: id,
      lines: [{ ticketTypeId: wave, qty }],
      maxPerPerson: 4,
      expiresAt: nowMs + this.p.holdMin * 60_000,
    });
    if (!r.ok) return false; // lost the race this second; try again
    this.resId[i] = id;
    this.resQty[i] = qty;
    this.heldTickets += qty;
    this.state[i] = CHECKOUT;
    const bot = this.isBot[i] === 1;
    if (!bot && this.rnd() < 0.1) return true; // abandons halfway: the hold simply expires
    const dur = bot ? 5 : 60 + Math.floor(this.rnd() * 121);
    this.schedule(this.t + dur, i);
    return true;
  }

  private pay(i: number) {
    const id = this.resId[i];
    if (!id || this.state[i] !== CHECKOUT) return;
    const failed = this.isBot[i] === 0 && this.rnd() < this.p.payFailPct / 100;
    if (failed) {
      this.s.paymentsFailed++;
      if (this.payTries[i] < 2) {
        this.payTries[i]++;
        this.schedule(this.t + 20, i); // tries another card
      } else {
        this.s.paymentsLost++; // gives up; the hold expires and returns to stock
      }
      return;
    }
    // Idempotency: a retried payment is the same order, so it can never be charged twice.
    const c = this.store.confirmSync(EVENT, id);
    if (c !== 1) {
      this.s.paymentsLost++; // paid after expiry → automatic refund in the real system
      this.state[i] = GAVE_UP;
      return;
    }
    if (this.payTries[i] > 0) this.s.paymentsRecovered++;
    const q = this.resQty[i];
    this.heldTickets -= q;
    this.s.sold += q;
    if (this.isBot[i]) this.s.ticketsToBots += q;
    this.state[i] = BOUGHT;
    if (this.s.sold > this.p.tickets) this.s.doubleSales = this.s.sold - this.p.tickets;
  }

  /** Advances one simulated second. Returns false when the launch is over. */
  step(): boolean {
    if (this.done) return false;
    const p = this.p;

    // 1) Arrivals (+ anti-bot at the door: Turnstile, then rate limits / per-person limits).
    for (const i of this.arrivalsAt.get(this.t) ?? []) {
      this.s.arrived++;
      if (this.isBot[i]) {
        const blocked = p.antiBotOn && (this.rnd() < 0.75 || this.rnd() < 0.6);
        if (blocked) {
          this.state[i] = BLOCKED;
          this.s.botsBlocked++;
          continue;
        }
        this.s.botsPassed++;
      }
      if (this.totalStock() === 0 && this.heldTickets === 0) {
        this.state[i] = WAITLIST;
        this.s.waitlisted++;
        continue;
      }
      this.state[i] = WAITING;
      if (!p.queueOn) {
        this.state[i] = TRYING;
        this.trying.add(i);
      } else if (this.t < 30) this.pool.push(i);
      else this.line.push(i);
    }
    this.arrivalsAt.delete(this.t);

    // 2) Queue admission at the configured rate (lazy formula from lib/engine/queue).
    let inQueue = 0;
    if (p.queueOn) {
      const total = this.admittedCount + this.pool.length + (this.line.length - this.lineHead);
      const state: QueueState = { status: "open", ratePerMin: p.ratePerMin, base: 0, baseAt: 0, total };
      const target = admittedUpTo(state, (this.t + 1) * 1000);
      while (this.admittedCount < target) {
        let i: number | undefined;
        if (this.pool.length) {
          const k = Math.floor(this.rnd() * this.pool.length); // random position for the launch wave
          i = this.pool[k];
          this.pool[k] = this.pool[this.pool.length - 1];
          this.pool.pop();
        } else if (this.lineHead < this.line.length) i = this.line[this.lineHead++];
        if (i === undefined) break;
        this.admittedCount++;
        this.state[i] = TRYING;
        this.trying.add(i);
      }
      inQueue = this.pool.length + (this.line.length - this.lineHead);
    }

    // 3) Server load: everyone hammering checkout without a queue; only admitted users with one.
    let load = 0;
    for (const i of this.trying) load += this.isBot[i] ? 10 : 1;
    const inCheckout = this.countState(CHECKOUT);
    // Checkout-path load only: queued fans poll a cheap, separately served status endpoint
    // every 3 s, which never reaches the reservation/checkout servers.
    load += inCheckout * 0.2;
    const served = load > 0 ? Math.min(1, p.capacity / load) : 1;
    this.s.loadPct = Math.round((load / p.capacity) * 100);
    this.s.peakLoadPct = Math.max(this.s.peakLoadPct, this.s.loadPct);
    if (load > p.capacity) {
      this.overloadStreak++;
      this.s.downSeconds++;
    } else this.overloadStreak = 0;
    const wasDown = this.siteDown;
    this.siteDown = this.overloadStreak >= 3;
    if (this.siteDown && !wasDown) this.log("siteDown", { load: this.s.loadPct });
    if (!this.siteDown && wasDown) this.log("siteUp");

    // 4) Reservation attempts (each succeeds only if the server answers this second).
    for (const i of [...this.trying]) {
      if (this.rnd() > served) {
        this.s.errors++;
        if (this.failSince[i] < 0) this.failSince[i] = this.t;
        if (!this.isBot[i] && this.t - this.failSince[i] > 90) {
          this.state[i] = GAVE_UP;
          this.s.gaveUp++;
          this.trying.delete(i);
        }
        continue;
      }
      if (this.tryReserve(i)) this.trying.delete(i);
    }

    // 5) Payments due this second.
    for (const i of this.actionsAt.get(this.t) ?? []) this.pay(i);
    this.actionsAt.delete(this.t);

    // 6) Lazy expiry: release holds that ran out (stock returns to the current wave).
    const expired = this.store.sweepSync(EVENT, this.t * 1000, 1_000_000);
    if (expired.length) this.recountHeld();

    // 6b) After sold out, released tickets go to the waitlist first (spec B3).
    if (this.s.soldOutAt !== null) {
      let offered = 0;
      while (this.totalStock() > 0 && this.waitlist.length) {
        const i = this.waitlist.shift()!;
        this.state[i] = TRYING;
        if (this.tryReserve(i)) offered++;
      }
      this.s.waitlistOffers += offered;
      this.pendingOffers += offered;
      // One log line per 30 s, not per second.
      if (this.pendingOffers && this.t - this.lastOfferLog >= 30) {
        this.log("waitlistOffer", { count: this.pendingOffers });
        this.pendingOffers = 0;
        this.lastOfferLog = this.t;
      }
    }

    // 7) Waves and sold out.
    const stock = this.stockByWave();
    stock.forEach((s, w) => {
      if (s === 0 && !this.waveDone[w]) {
        this.waveDone[w] = true;
        if (w < WAVES.length - 1) this.log("waveSoldOut", { wave: w + 1, next: w + 2 });
      }
    });
    if (this.s.soldOutAt === null && stock.every((x) => x === 0)) {
      this.s.soldOutAt = this.t;
      const moved = inQueue + this.trying.size;
      this.log("soldOut", { moved });
      // Spec B1.6: the queue closes and the rest are offered the waitlist.
      const toWaitlist = (i: number) => {
        this.state[i] = WAITLIST;
        this.waitlist.push(i);
      };
      this.pool.forEach(toWaitlist);
      for (let k = this.lineHead; k < this.line.length; k++) toWaitlist(this.line[k]);
      this.trying.forEach(toWaitlist);
      this.s.waitlisted += moved;
      this.pool = [];
      this.lineHead = this.line.length;
      this.trying.clear();
    }

    if (this.t === 0) this.log("start", { people: p.people, tickets: p.tickets });
    if (this.t === 1 && this.s.botsBlocked) this.log("botsBlocked", { count: this.s.botsBlocked });

    if (this.t % 5 === 0) {
      this.series.push({ t: this.t, inQueue, admitted: this.admittedCount, sold: this.s.sold, load: Math.round(load), capacity: p.capacity });
    }

    this.t++;
    const nothingLeft =
      this.arrivalsAt.size === 0 && this.trying.size === 0 && this.actionsAt.size === 0 && this.heldTickets === 0 &&
      (inQueue === 0 || this.s.soldOutAt !== null);
    if (nothingLeft || this.t > 3 * 3600) {
      this.done = true;
      if (this.pendingOffers) this.log("waitlistOffer", { count: this.pendingOffers });
      this.log("finished", { sold: this.s.sold });
    }
    return !this.done;
  }

  private recountHeld() {
    // Sold + stock + holds must always equal the initial tickets (checked in the snapshot).
    let checkout = 0;
    for (let i = 0; i < this.n; i++) {
      if (this.state[i] === CHECKOUT) {
        const id = this.resId[i];
        if (id && this.store.peekHeld(id)) checkout += this.resQty[i];
        else {
          this.state[i] = GAVE_UP; // their hold expired
          this.resId[i] = null;
        }
      }
    }
    this.heldTickets = checkout;
  }

  private countState(st: number) {
    let c = 0;
    for (let i = 0; i < this.n; i++) if (this.state[i] === st) c++;
    return c;
  }

  snapshot(): SimSnapshot {
    const stockByWave = this.stockByWave();
    const stockLeft = stockByWave.reduce((a, b) => a + b, 0);
    const series = this.series;
    const logs = this.logs;
    this.series = [];
    this.logs = [];
    return {
      ...this.s,
      t: this.t,
      done: this.done,
      inQueue: this.pool.length + (this.line.length - this.lineHead),
      admitted: this.admittedCount,
      inCheckout: this.countState(CHECKOUT),
      stockByWave,
      heldNow: this.heldTickets,
      siteDown: this.siteDown,
      series,
      logs,
      invariantOk: this.s.sold + stockLeft + this.heldTickets === this.p.tickets && this.s.doubleSales === 0,
    };
  }
}
