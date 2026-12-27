"use client";

import Link from "next/link";
import { useRef } from "react";
import { Arrow } from "./Arrow";
import { gsap, MOTION_OK, useGSAP } from "./gsap";
import styles from "./Story.module.css";

const SENTENCE = "Something spicy under ₹300, no peanuts. I'm vegetarian.";
// A real dish from the dataset: Kadai Paneer (Combo), D1216.
const CHECKS = [
  ["Spicy", "Kadai paneer, 4 of 5"],
  ["Under ₹300", "₹184 in total"],
  ["No peanuts", "None listed"],
  ["Vegetarian", "No meat, fish or egg"],
];

/** Where the lit window of block.webp sits on screen, after object-fit has cropped the photo. */
function litWindow(image: HTMLImageElement) {
  const { clientWidth, clientHeight, naturalWidth, naturalHeight } = image;
  const scale = Math.max(clientWidth / naturalWidth, clientHeight / naturalHeight);
  const [cropX = 50, cropY = 50] = getComputedStyle(image).objectPosition.split(" ").map(Number.parseFloat);
  return {
    x: naturalWidth * scale * 0.307 + ((clientWidth - naturalWidth * scale) * cropX) / 100,
    y: naturalHeight * scale * 0.459 + ((clientHeight - naturalHeight * scale) * cropY) / 100,
  };
}

/** Position of the dish chapter, where the film plays. */
const COOKING = 3;

/** One evening, told by the clock. With motion the chapters share one screen. Without it they follow each other. */
export function Story() {
  const story = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const media = gsap.matchMedia();
      media.add(MOTION_OK, () => {
        const chapters = gsap.utils.toArray<HTMLElement>("[data-chapter]");
        const film = story.current?.querySelector("video");
        const timeline = gsap.timeline({
          defaults: { ease: "power1.inOut" },
          onUpdate: () => {
            if (!film) return;
            const isCooking = timeline.time() > COOKING - 0.2;
            if (isCooking && film.paused && !film.ended) void film.play().catch(() => undefined);
            if (!isCooking && film.currentTime > 0) {
              film.pause();
              film.currentTime = 0;
            }
          },
          scrollTrigger: {
            trigger: story.current,
            start: "top top",
            end: "bottom bottom",
            scrub: 0.9,
            invalidateOnRefresh: true,
          },
        });

        chapters.forEach((chapter, i) => {
          const parts = gsap.utils.selector(chapter);
          const previous = chapters[i - 1];
          const start = i - 0.35;
          if (previous) {
            const leaving = previous.querySelectorAll("[data-view]");
            timeline.set(chapter, { visibility: "visible" }, start);
            if (chapter.dataset.enter === "window") {
              timeline
                .to(
                  leaving,
                  {
                    scale: 6,
                    transformOrigin: "0 0",
                    x: (_, image: HTMLImageElement) => image.clientWidth / 2 - 6 * litWindow(image).x,
                    y: (_, image: HTMLImageElement) => image.clientHeight / 2 - 6 * litWindow(image).y,
                    duration: 0.6,
                    ease: "power2.in",
                  },
                  start - 0.2,
                )
                .from(chapter, { opacity: 0, duration: 0.2 }, start + 0.2);
            } else if (chapter.dataset.enter === "wipe") {
              timeline
                .fromTo(
                  chapter,
                  { clipPath: "inset(0 0 0 100%)" },
                  { clipPath: "inset(0 0 0 0%)", duration: 0.45 },
                  start,
                )
                .from(parts("[data-view]"), { xPercent: 28, duration: 0.45 }, start)
                .to(leaving, { xPercent: -18, duration: 0.45 }, start);
            } else {
              timeline.from(chapter, { opacity: 0, duration: 0.35 }, start);
            }
            timeline.from(parts("[data-line]"), { y: 50, autoAlpha: 0, duration: 0.25, stagger: 0.05 }, i);
          }
          if (i < chapters.length - 1) {
            timeline.to(parts("[data-copy]"), { y: -50, autoAlpha: 0, duration: 0.18 }, i + 0.5);
          }
        });
        timeline
          .from("[data-said]", { opacity: 0.16, duration: 0.05, stagger: 0.035 }, 1.02)
          .from("[data-check]", { "--drawn": 0, duration: 0.15, stagger: 0.06 }, COOKING + 0.1)
          .to({}, { duration: 0.35 });

        gsap.from("[data-opening] > *", { y: 34, autoAlpha: 0, duration: 1, ease: "power3.out", stagger: 0.12 });
      });
    },
    { scope: story },
  );

  return (
    <div ref={story} className={styles.story}>
      <div className={styles.stage}>
        <section className={`${styles.chapter} ${styles.street}`} data-chapter>
          <img
            src="/story/block.webp"
            alt="A small Indian neighbourhood at night, with one lit window and an open kitchen"
            className={styles.block}
            fetchPriority="high"
            data-view
          />
          <div className={`${styles.copy} ${styles.opening}`} data-copy data-opening>
            <p className={styles.time}>8:10 pm</p>
            <h1>Dinner, in one sentence</h1>
            <p>Behind one lit window, someone is hungry.</p>
            <Link href="/login?new=1" className={styles.button}>
              Start ordering
              <Arrow />
            </Link>
          </div>
        </section>

        <section className={styles.chapter} data-chapter data-enter="window">
          <img src="/story/evening.webp" alt="A rainy evening by the window, phone in hand" data-view />
          <div className={styles.copy} data-copy>
            <p className={styles.time} data-line>
              8:11 pm
            </p>
            <h2 aria-label={SENTENCE}>
              {SENTENCE.split(" ").map((word) => (
                <span key={word} data-said>
                  {word}{" "}
                </span>
              ))}
            </h2>
            <p data-line>You say it once, the way you would tell a friend.</p>
          </div>
        </section>

        <section className={styles.chapter} data-chapter data-enter="wipe">
          <img src="/story/kitchen.webp" alt="A cook tossing paneer over a low flame" data-view />
          <div className={styles.copy} data-copy>
            <p className={styles.time} data-line>
              8:12 pm
            </p>
            <h2 data-line>Genie finds the kitchen</h2>
            <p data-line>
              It looks through 3,000 dishes and keeps the ones that are open, in your city and safe for you.
            </p>
          </div>
        </section>

        <section className={styles.chapter} data-chapter data-enter="fade">
          <img src="/story/dish.webp" alt="" data-view />
          <video
            src="/story/dish.mp4"
            poster="/story/gravy.webp"
            aria-label="Kadai paneer coming together in a black iron pan"
            muted
            playsInline
            preload="auto"
            data-view
          />
          <div className={styles.copy} data-copy>
            <p className={styles.time} data-line>
              8:12 pm
            </p>
            <h2 data-line>Every word is checked</h2>
            <dl>
              {CHECKS.map(([asked, found]) => (
                <div key={asked} data-line data-check>
                  <dt>{asked}</dt>
                  <dd>{found}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className={styles.chapter} data-chapter data-enter="fade">
          <img src="/story/dish.webp" alt="" data-view />
          <div className={styles.copy} data-copy>
            <p className={styles.time} data-line>
              8:13 pm
            </p>
            <h2 data-line>It waits for your yes</h2>
            <p data-line>
              You see the dish, the total and the address first. Above ₹2,000 it asks twice. Without a yes, nothing is
              ordered.
            </p>
          </div>
        </section>

        <section className={styles.chapter} data-chapter data-enter="wipe">
          <img src="/story/door.webp" alt="A paper bag of food handed over at the front door" data-view />
          <div className={styles.copy} data-copy>
            <p className={styles.time} data-line>
              8:57 pm
            </p>
            <h2 data-line>Dinner is at the door</h2>
            <p data-line>One sentence, one yes, 44 minutes.</p>
          </div>
        </section>
      </div>
    </div>
  );
}
