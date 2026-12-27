"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { rupees } from "@/lib/money";
import { Arrow } from "./Arrow";
import styles from "./CravingHero.module.css";
import { Chilli, GulabJamun, Idli, Kadai, Leaf, Pistachio } from "./Dishes";
import { gsap, MOTION_OK, useGSAP } from "./gsap";

// Real dishes from the dataset.
const CRAVINGS = [
  {
    word: "spicy",
    Dish: Kadai,
    Piece: Chilli,
    name: "Kadai Paneer (Combo)",
    from: "Chaat House 49, Bengaluru",
    price: 184,
    checks: ["Vegetarian", "Spice 4 of 5", "No peanuts listed"],
  },
  {
    word: "light",
    Dish: Idli,
    Piece: Leaf,
    name: "Idli Sambar (Large)",
    from: "Dosa Darbar 58, Hyderabad",
    price: 272,
    checks: ["Vegetarian", "Spice 0 of 5", "No allergens listed"],
  },
  {
    word: "sweet",
    Dish: GulabJamun,
    Piece: Pistachio,
    name: "Gulab Jamun (Regular)",
    from: "Chaat Point 23, Pune",
    price: 151,
    checks: ["Vegetarian", "No nuts listed", "Under ₹200"],
  },
] as const;
type Craving = (typeof CRAVINGS)[number];

/** How far a piece is from the middle of the dish, so the pieces can burst out of it. */
const towardsDish = (axis: "x" | "y") => (_: number, piece: HTMLElement) => {
  const dish = piece.parentElement;
  if (!dish) return 0;
  return axis === "x"
    ? dish.offsetWidth / 2 - piece.offsetLeft - piece.offsetWidth / 2
    : dish.offsetHeight / 2 - piece.offsetTop - piece.offsetHeight / 2;
};

export function CravingHero() {
  const [craving, setCraving] = useState<Craving>(CRAVINGS[0]);
  const { word, Dish, Piece } = craving;
  const hero = useRef<HTMLElement>(null);
  const isFirst = useRef(true);
  const isLeaving = useRef(false);

  const { contextSafe } = useGSAP(
    () => {
      const media = gsap.matchMedia();
      media.add(MOTION_OK, () => {
        const timeline = gsap.timeline({ defaults: { ease: "power3.out" } });
        if (!isFirst.current) {
          timeline.from("[data-letter]", {
            yPercent: 110,
            rotation: 14,
            autoAlpha: 0,
            duration: 0.7,
            ease: "back.out(1.7)",
            stagger: 0.05,
          });
        }
        timeline
          .fromTo(
            "[data-dish]",
            { x: () => -window.innerWidth * 0.75, rotation: -400, autoAlpha: 1 },
            { x: 0, rotation: 0, duration: 1.15 },
            0.05,
          )
          .fromTo(
            "[data-piece]",
            { x: towardsDish("x"), y: towardsDish("y"), scale: 0, rotation: -260, autoAlpha: 1 },
            { x: 0, y: 0, scale: 1, rotation: 0, duration: 0.9, ease: "back.out(1.8)", stagger: 0.06 },
            0.7,
          )
          .from("[data-slip]", { clipPath: "inset(0 0 100% 0)", y: -24, duration: 0.7 }, 0.75)
          .from("[data-check]", { x: -14, autoAlpha: 0, duration: 0.35, stagger: 0.12 }, 1.05);
        isFirst.current = false;
      });
    },
    { scope: hero, dependencies: [word], revertOnUpdate: true },
  );

  useGSAP(
    () => {
      const media = gsap.matchMedia();
      media.add(MOTION_OK, () => {
        gsap
          .timeline({
            defaults: { ease: "none" },
            scrollTrigger: { trigger: hero.current, start: "top top", end: "bottom top", scrub: 0.6 },
          })
          .to("[data-word]", { scale: 1.25, yPercent: -12 }, 0)
          .to("[data-food]", { rotation: 100, y: 120 }, 0);
      });
      media.add(`${MOTION_OK} and (hover: hover)`, () => {
        const follow = (target: string, distance: number) => {
          const x = gsap.quickTo(target, "x", { duration: 0.9, ease: "power3" });
          const y = gsap.quickTo(target, "y", { duration: 0.9, ease: "power3" });
          return (dx: number, dy: number) => {
            x(dx * distance);
            y(dy * distance);
          };
        };
        const layers = [follow("[data-near]", 60), follow("[data-far]", -28)];
        const move = (event: PointerEvent) => {
          for (const layer of layers) layer(event.clientX / innerWidth - 0.5, event.clientY / innerHeight - 0.5);
        };
        const element = hero.current;
        element?.addEventListener("pointermove", move);
        return () => element?.removeEventListener("pointermove", move);
      });
    },
    { scope: hero },
  );

  const choose = contextSafe((next: Craving) => {
    if (next === craving || isLeaving.current) return;
    if (!window.matchMedia(MOTION_OK).matches) return setCraving(next);
    isLeaving.current = true;
    gsap
      .timeline({
        defaults: { ease: "power2.in", overwrite: "auto" },
        onComplete: () => {
          isLeaving.current = false;
          setCraving(next);
        },
      })
      .to("[data-letter]", { yPercent: 90, rotation: -10, autoAlpha: 0, duration: 0.32, stagger: 0.03 }, 0)
      .to("[data-piece]", { scale: 0, rotation: 180, duration: 0.28, stagger: 0.02 }, 0)
      .to("[data-dish]", { x: () => window.innerWidth * 0.75, rotation: 400, duration: 0.6 }, 0.05)
      .to("[data-slip]", { y: 60, autoAlpha: 0, duration: 0.3 }, 0.1);
  });

  return (
    <section ref={hero} className={styles.hero} data-craving={word}>
      <nav className={styles.bar} aria-label="Main">
        <span className={styles.brand}>Twiggy Genie</span>
        <a href="#rules">How it stays safe</a>
        <a href="#assistants">Use it in Claude</a>
        <Link href="/login">Log in</Link>
      </nav>

      <h1 className={styles.say} aria-label={`I want something ${word}`}>
        I want something
        <span className={styles.word} data-word>
          <span key={word} data-far>
            {[...word].map((letter, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: letters repeat and never move
              <span key={i} className={styles.letter} data-letter>
                {letter}
              </span>
            ))}
          </span>
        </span>
      </h1>

      <div className={styles.food} key={word} data-food>
        <div className={styles.plate} data-dish>
          <Dish />
        </div>
        {[1, 2, 3, 4].map((n) => (
          <span key={n} className={styles.piece} data-piece>
            <span data-near>
              <Piece />
            </span>
          </span>
        ))}
      </div>

      <div className={styles.start}>
        <fieldset className={styles.words}>
          <legend>Change the craving</legend>
          {CRAVINGS.map((c) => (
            <button key={c.word} type="button" aria-pressed={c === craving} onClick={() => choose(c)}>
              {c.word}
            </button>
          ))}
        </fieldset>
        <p>Say it like that. Genie finds the dish, checks it and waits for your yes.</p>
        <Link href="/login?new=1" className={styles.button}>
          Start ordering
          <Arrow />
        </Link>
      </div>

      <div className={styles.slip} aria-live="polite">
        <div className={styles.paper} key={word} data-slip>
          <p className={styles.dish}>
            {craving.name}
            <strong>{rupees(craving.price)}</strong>
          </p>
          <p className={styles.from}>{craving.from}</p>
          <ul>
            {craving.checks.map((check) => (
              <li key={check} data-check>
                {check}
              </li>
            ))}
          </ul>
          <p className={styles.waiting}>Waiting for your yes</p>
        </div>
      </div>
    </section>
  );
}
