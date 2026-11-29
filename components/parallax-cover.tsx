"use client";

import { useRef } from "react";
import Image from "next/image";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(ScrollTrigger, useGSAP);

/** Event cover that sinks slower than the page as you scroll, so the stage feels deep. */
export function ParallaxCover({ src }: { src: string }) {
  const box = useRef<HTMLDivElement>(null);
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.fromTo(
          "[data-cover]",
          { yPercent: -6, scale: 1.12 },
          { yPercent: 10, scale: 1.12, ease: "none", scrollTrigger: { trigger: box.current, start: "top top", end: "bottom top", scrub: true } },
        );
      });
      return () => mm.revert();
    },
    { scope: box },
  );
  return (
    <div ref={box} className="absolute inset-0">
      <div data-cover className="absolute inset-0 will-change-transform">
        <Image src={src} alt="" fill priority sizes="(min-width: 1152px) 1152px, 100vw" className="object-cover" />
      </div>
    </div>
  );
}
