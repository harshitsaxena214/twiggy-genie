import Link from "next/link";
import { Arrow } from "./Arrow";
import styles from "./Landing.module.css";

const CHECKS = [
  { asked: "spicy", found: "Kadai Paneer, spice 4 of 5" },
  { asked: "under ₹300", found: "₹272 in total" },
  { asked: "in 30 minutes", found: "about 24 minutes" },
  { asked: "no peanuts", found: "none listed" },
  { asked: "vegetarian", found: "no meat, fish or egg" },
];

const RULES = [
  { name: "Your diet", rule: "Vegetarian, Jain, with eggs or anything. A dish that doesn't fit can't enter the cart." },
  {
    name: "Your allergies",
    rule: "Checked when you add, preview and order. If we can't check an allergy, we tell you.",
  },
  { name: "Your limit", rule: "Say “under 300” and the whole order stays under 300. Above ₹2,000, Genie asks twice." },
  { name: "Your yes", rule: "You see the dishes, total and address first. Without your yes, nothing is ordered." },
];

export function Landing() {
  return (
    <div className={styles.page}>
      <nav className={styles.bar} aria-label="Main">
        <span className={styles.brand}>Twiggy Genie</span>
        <a href="#rules">How it stays safe</a>
        <a href="#assistants">Use it in Claude</a>
        <Link href="/login">Log in</Link>
      </nav>

      <main>
        <section className={styles.hero}>
          <div className={styles.pitch}>
            <h1>Dinner in one sentence</h1>
            <blockquote>“Something spicy under ₹300, in 30 minutes, no peanuts. I'm vegetarian.”</blockquote>
            <p>Genie finds the dish, checks every word and waits for your yes.</p>
            <Link href="/login?new=1" className={styles.button}>
              Start ordering
              <Arrow />
            </Link>
          </div>

          <div className={styles.bag}>
            <div className={styles.slip}>
              <p className={styles.shop}>Tadka Cafe 73</p>
              <dl>
                {CHECKS.map(({ asked, found }) => (
                  <div key={asked}>
                    <dt>{asked}</dt>
                    <dd>{found}</dd>
                  </div>
                ))}
              </dl>
              <p className={styles.waiting}>Waiting for your yes</p>
            </div>
          </div>
        </section>

        <section id="rules" className={styles.rules}>
          <h2>Four things Genie can't skip</h2>
          <dl>
            {RULES.map(({ name, rule }) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{rule}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section id="assistants" className={styles.assistants}>
          <div>
            <h2>Already talking to Claude?</h2>
            <p>Order from there too. Create an account, open Profile and copy your private token.</p>
          </div>
          <ol aria-label="Example order from another assistant">
            <li className={styles.you}>Get me chicken biryani for two from Twiggy</li>
            <li>2 × Hyderabadi Chicken Biryani, ₹462, about 32 minutes. Shall I place it?</li>
            <li className={styles.you}>Yes</li>
            <li>Placed. Masala Cafe 68 is on it.</li>
          </ol>
        </section>

        <section className={styles.end}>
          <h2>So, what are you hungry for?</h2>
          <Link href="/login?new=1" className={styles.button}>
            Start ordering
            <Arrow />
          </Link>
          <p>
            120 restaurants and 3,000 dishes in six Indian cities. This is a contest project, so restaurants, orders and
            deliveries are simulated.
          </p>
        </section>
      </main>
    </div>
  );
}
