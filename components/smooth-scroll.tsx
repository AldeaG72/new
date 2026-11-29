"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import Lenis from "lenis";
import "lenis/dist/lenis.css";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

// Smooth scrolling for the browsing pages only. Buying, queueing, scanning and the
// organizer / admin panels keep native scrolling: they are tools, and the timer, forms
// and tables must react exactly like the browser does.
const NATIVE = /^\/(admin|organizer|scan|control-room|tickets|login)(\/|$)|\/(checkout|queue|waitlist)(\/|$)/;

/** Lenis on the window, driven by GSAP's ticker so ScrollTrigger animations stay in sync. */
export function SmoothScroll() {
  const pathname = usePathname();

  useEffect(() => {
    if (NATIVE.test(pathname) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    gsap.registerPlugin(ScrollTrigger);
    const lenis = new Lenis({ lerp: 0.12, anchors: true, autoRaf: false });
    lenis.on("scroll", ScrollTrigger.update);
    const tick = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);
    return () => {
      gsap.ticker.remove(tick);
      lenis.destroy();
    };
  }, [pathname]);

  return null;
}
