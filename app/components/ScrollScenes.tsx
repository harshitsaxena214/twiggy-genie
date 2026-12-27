"use client";

import { type ReactNode, useRef } from "react";
import { gsap, MOTION_OK, useGSAP } from "./gsap";

/** Scroll motion for the sections marked with data-scene. Without it they are ordinary, complete sections. */
export function ScrollScenes({ children }: { children: ReactNode }) {
  const scope = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const media = gsap.matchMedia();
      media.add(MOTION_OK, () => {
        const when = (trigger: string, start = "top 72%") => ({ trigger, start, once: true });

        gsap.from("[data-scene=rules] h2", {
          xPercent: 22,
          ease: "none",
          scrollTrigger: { trigger: "[data-scene=rules]", start: "top bottom", end: "top 15%", scrub: 0.8 },
        });
        gsap.from("[data-rule]", {
          clipPath: "inset(0 100% 0 0)",
          x: -40,
          duration: 0.9,
          ease: "power3.out",
          stagger: 0.14,
          scrollTrigger: when("[data-scene=rules] dl"),
        });

        gsap.from("[data-bubble]", {
          scale: 0.4,
          y: 50,
          autoAlpha: 0,
          transformOrigin: (_, bubble: HTMLElement) => (bubble.dataset.bubble === "you" ? "100% 100%" : "0% 100%"),
          duration: 0.55,
          ease: "back.out(1.6)",
          stagger: 0.45,
          scrollTrigger: when("[data-scene=chat] ol"),
        });

        gsap.from("[data-roll]", {
          x: () => window.innerWidth * 0.7,
          rotation: 540,
          ease: "none",
          stagger: 0.12,
          scrollTrigger: { trigger: "[data-scene=end]", start: "top 90%", end: "bottom bottom", scrub: 0.8 },
        });
      });
    },
    { scope },
  );

  return <div ref={scope}>{children}</div>;
}
