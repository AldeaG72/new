/// <reference lib="webworker" />
// Control-room simulator (spec C2): runs the real engine in a Web Worker in 1-second
// simulated steps and posts an aggregated snapshot every 250 ms, so the page stays fluid.
import { Simulation, type SimParams } from "../lib/sim/simulate";

type Msg =
  | { type: "start"; params: SimParams; speed: number }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "speed"; speed: number }
  | { type: "reset" };

let sim: Simulation | null = null;
let speed = 10; // simulated seconds per real second
let running = false;
let carry = 0;
let tick: ReturnType<typeof setInterval> | null = null;
let post: ReturnType<typeof setInterval> | null = null;

function stop() {
  if (tick) clearInterval(tick);
  if (post) clearInterval(post);
  tick = post = null;
  running = false;
}

function publish() {
  if (sim) (self as DedicatedWorkerGlobalScope).postMessage({ type: "snapshot", snapshot: sim.snapshot() });
}

function loop() {
  if (!sim || !running) return;
  carry += speed / 10; // tick every 100 ms
  let steps = Math.floor(carry);
  carry -= steps;
  while (steps-- > 0) {
    if (!sim.step()) {
      stop();
      publish();
      return;
    }
  }
}

function startTimers() {
  running = true;
  tick = setInterval(loop, 100);
  post = setInterval(publish, 250);
}

self.onmessage = (e: MessageEvent<Msg>) => {
  const m = e.data;
  if (m.type === "start") {
    stop();
    sim = new Simulation(m.params);
    speed = m.speed;
    carry = 0;
    publish();
    startTimers();
  } else if (m.type === "pause") {
    stop();
    publish();
  } else if (m.type === "resume" && sim && !running) {
    startTimers();
  } else if (m.type === "speed") {
    speed = m.speed;
  } else if (m.type === "reset") {
    stop();
    sim = null;
  }
};
