"use client";

import { useRef } from "react";
import Link from "next/link";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { Countdown } from "@/components/countdown";
import SplitText from "@/components/react-bits/split-text";

gsap.registerPlugin(ScrollTrigger, useGSAP);

/** A die-cut notch: a circle of page colour centred on the perforation, cut in half along it. */
const NOTCH = "pointer-events-none absolute z-10 size-6 rounded-full bg-bg md:size-7";
// Phones tear along the bottom edge (ticket keeps the top half); wider screens along the right edge.
const NOTCH_TICKET = "[clip-path:inset(0_0_50%_0)] md:[clip-path:inset(0_50%_0_0)]";
const NOTCH_STUB = "[clip-path:inset(50%_0_0_0)] md:[clip-path:inset(0_0_0_50%)]";

type NextLaunch = { title: string; slug: string; city: string | null; onsaleAt: string } | null;

/**
 * The landing hero is a ticket: the main part carries the promise, the lime stub carries the
 * next real launch. Scrolling past it tears the stub off along the perforation, the way a
 * ticket is torn at the door. That is the page's one big motion; everything else stays still.
 */
export function HomeHero({
  headline,
  sub,
  nextLaunch,
  labels,
}: {
  headline: string;
  sub: string;
  nextLaunch: NextLaunch;
  labels: { next: string; none: string; see: string; find: string; pro: string };
}) {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add({ motion: "(prefers-reduced-motion: no-preference)", wide: "(min-width: 768px)" }, (ctx) => {
        const { motion, wide } = ctx.conditions as { motion: boolean; wide: boolean };
        if (!motion) return;
        // The stub "prints" in after the headline starts.
        gsap.from("[data-stub-inner]", { clipPath: wide ? "inset(0 0 100% 0)" : "inset(0 100% 0 0)", duration: 0.9, delay: 0.45, ease: "power3.out", clearProps: "clipPath" });
        // Tear-off, scrubbed by the scroll position.
        gsap.to("[data-stub]", {
          rotate: wide ? 7 : 3,
          x: wide ? 28 : 0,
          y: wide ? 110 : 56,
          transformOrigin: wide ? "0% 0%" : "0% 0%",
          ease: "none",
          scrollTrigger: { trigger: root.current, start: "top top+=40", end: "bottom top", scrub: 0.6 },
        });
        // The die-cut notches belong to the whole ticket: once the stub starts to come away they
        // fade within the first few pixels, so no dark half-circles are left on either piece.
        gsap.to("[data-notch]", {
          opacity: 0,
          ease: "none",
          scrollTrigger: { trigger: root.current, start: "top top+=40", end: "top top-=20", scrub: 0.3 },
        });
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <section ref={root} className="relative py-8 sm:py-12">
      <div className="relative grid md:grid-cols-[minmax(0,1fr)_minmax(250px,320px)]">
        {/* Main part of the ticket */}
        <div className="relative rounded-t-[28px] bg-paper px-6 pb-9 pt-8 text-ink sm:px-10 sm:pt-10 md:rounded-l-[28px] md:rounded-tr-none md:pb-12">
          {/* Perforation and the two die-cut notches, on the edge the stub tears from. Each notch is
              cut in half along the perforation (this half on the ticket, the other on the stub), and
              both halves fade out as soon as the stub starts to tear. */}
          <div aria-hidden className="pointer-events-none absolute inset-x-6 bottom-0 border-b-2 border-dashed border-ink/35 md:inset-x-auto md:inset-y-7 md:right-0 md:border-b-0 md:border-r-2" />
          <span data-notch aria-hidden className={`${NOTCH} ${NOTCH_TICKET} -bottom-3 -left-3 md:-right-3.5 md:-top-3.5 md:bottom-auto md:left-auto`} />
          <span data-notch aria-hidden className={`${NOTCH} ${NOTCH_TICKET} -bottom-3 -right-3 md:-bottom-3.5 md:-right-3.5`} />

          {/* Split-flap style reveal, like a departures board turning over */}
          <SplitText
            tag="h1"
            text={headline}
            trigger="load"
            splitType="words, chars"
            effect="flip"
            delay={16}
            duration={0.8}
            textAlign="left"
            className="block max-w-[13ch] font-poster text-[clamp(3.4rem,10.5vw,8.75rem)] font-black leading-[0.88] tracking-[-0.005em] text-balance"
          />
          <p className="mt-7 max-w-xl text-lg leading-relaxed text-ink/75 text-pretty">{sub}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            {/* Fans first: the main action is finding a show; login lives in the header */}
            <a href="#whats-on" className="inline-flex min-h-12 items-center rounded-full bg-ink px-6 font-semibold text-paper transition hover:bg-ink/85">
              {labels.find}
            </a>
            <Link href="/pro" className="inline-flex min-h-12 items-center rounded-full border-2 border-ink/80 px-6 font-semibold text-ink transition hover:bg-ink/5">
              {labels.pro}
            </Link>
          </div>
        </div>

        {/* Stub: the next real launch */}
        <div data-stub className="relative will-change-transform">
          {/* The stub's halves of the two notches */}
          <span data-notch aria-hidden className={`${NOTCH} ${NOTCH_STUB} -left-3 -top-3 md:-left-3.5 md:-top-3.5`} />
          <span data-notch aria-hidden className={`${NOTCH} ${NOTCH_STUB} -right-3 -top-3 md:-bottom-3.5 md:-left-3.5 md:right-auto md:top-auto`} />
          <div
            data-stub-inner
            className="flex h-full flex-col justify-between gap-6 rounded-b-[28px] bg-accent px-6 py-8 text-accent-fg sm:px-8 md:rounded-r-[28px] md:rounded-bl-none md:py-10"
          >
            {nextLaunch ? (
              <>
                <div>
                  <p className="text-sm font-semibold text-accent-fg/70">{labels.next}</p>
                  <p className="mt-2 font-poster text-4xl font-black leading-[0.9]">{nextLaunch.title}</p>
                  {nextLaunch.city && <p className="mt-2 text-sm font-medium text-accent-fg/75">{nextLaunch.city}</p>}
                </div>
                <div>
                  <p className="font-poster text-5xl font-black tabular-nums leading-none">
                    <Countdown to={nextLaunch.onsaleAt} onDoneReload={false} />
                  </p>
                  <Link href={`/e/${nextLaunch.slug}`} className="mt-5 inline-flex min-h-11 items-center rounded-full bg-accent-fg px-5 text-sm font-semibold text-accent hover:opacity-90">
                    {labels.see}
                  </Link>
                </div>
              </>
            ) : (
              <p className="font-poster text-3xl font-black leading-tight">{labels.none}</p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
