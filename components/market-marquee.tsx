"use client";

import { useEffect, useRef } from "react";
import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(useGSAP);

/**
 * The Market row as a band that drifts on its own, like tickets on a conveyor, on devices with a
 * mouse. It stops while the pointer is over it or a ticket has keyboard focus, so anything can be
 * read and clicked. On touch screens, and with reduced motion, it is a plain row you swipe and
 * that stays where you left it: no moving targets under a thumb. The second copy only closes the
 * loop: it is hidden from assistive tech, can't be tabbed into, and only exists while drifting.
 */
const DRIFT = "(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)";

export function MarketMarquee({ children, secondsPerItem = 5, count }: { children: React.ReactNode; secondsPerItem?: number; count: number }) {
  const box = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const clone = useRef<HTMLDivElement>(null);

  // `inert` keeps the duplicate out of the tab order and away from screen readers.
  useEffect(() => {
    clone.current?.setAttribute("inert", "");
  }, []);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(DRIFT, () => {
        const el = box.current!;
        const tween = gsap.to(track.current, { xPercent: -50, ease: "none", duration: Math.max(20, count * secondsPerItem), repeat: -1 });
        // Ease to a stop and back instead of freezing abruptly.
        const slow = () => gsap.to(tween, { timeScale: 0, duration: 0.5, overwrite: true });
        const go = () => gsap.to(tween, { timeScale: 1, duration: 0.8, overwrite: true });
        el.addEventListener("pointerenter", slow);
        el.addEventListener("pointerleave", go);
        el.addEventListener("focusin", slow);
        el.addEventListener("focusout", go);
        return () => {
          el.removeEventListener("pointerenter", slow);
          el.removeEventListener("pointerleave", go);
          el.removeEventListener("focusin", slow);
          el.removeEventListener("focusout", go);
        };
      });
      return () => mm.revert();
    },
    { scope: box, dependencies: [count] },
  );

  return (
    <div
      ref={box}
      className="no-scrollbar -mx-5 snap-x snap-mandatory overflow-x-auto overscroll-x-contain py-2 sm:-mx-8 [@media(hover:hover)_and_(pointer:fine)_and_(prefers-reduced-motion:no-preference)]:snap-none [@media(hover:hover)_and_(pointer:fine)_and_(prefers-reduced-motion:no-preference)]:overflow-hidden [@media(hover:hover)_and_(pointer:fine)_and_(prefers-reduced-motion:no-preference)]:[mask-image:linear-gradient(90deg,transparent,#000_6%,#000_94%,transparent)]"
    >
      <div ref={track} className="flex w-max">
        <div className="flex gap-4 pl-5 pr-4 *:snap-start *:scroll-ml-5 sm:pl-8 sm:*:scroll-ml-8">{children}</div>
        <div ref={clone} aria-hidden className="hidden gap-4 pr-4 [@media(hover:hover)_and_(pointer:fine)_and_(prefers-reduced-motion:no-preference)]:flex">
          {children}
        </div>
      </div>
    </div>
  );
}
