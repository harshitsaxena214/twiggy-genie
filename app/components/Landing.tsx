import Link from "next/link";
import { Arrow } from "./Arrow";
import { CravingHero } from "./CravingHero";
import { GulabJamun, Idli, Kadai } from "./Dishes";
import styles from "./Landing.module.css";
import { ScrollScenes } from "./ScrollScenes";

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
      <main>
        <CravingHero />
        <ScrollScenes>
          <section id="rules" data-scene="rules" className={styles.rules}>
            <h2>Four things Genie can't skip</h2>
            <dl>
              {RULES.map(({ name, rule }) => (
                <div key={name} data-rule>
                  <dt>{name}</dt>
                  <dd>{rule}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section id="assistants" data-scene="chat" className={styles.assistants}>
            <div>
              <h2>Already talking to Claude?</h2>
              <p>Order from there too. Create an account, open Profile and copy your private token.</p>
            </div>
            <ol aria-label="Example order from another assistant">
              <li className={styles.you} data-bubble="you">
                Get me chicken biryani for two from Twiggy
              </li>
              <li data-bubble="genie">2 × Hyderabadi Chicken Biryani, ₹462, about 32 minutes. Shall I place it?</li>
              <li className={styles.you} data-bubble="you">
                Yes
              </li>
              <li data-bubble="genie">Placed. Masala Cafe 68 is on it.</li>
            </ol>
          </section>

          <section className={styles.end} data-scene="end">
            <h2>So, what are you hungry for?</h2>
            <Link href="/login?new=1" className={styles.button}>
              Start ordering
              <Arrow />
            </Link>
            <p>
              120 restaurants and 3,000 dishes in six Indian cities. This is a contest project, so restaurants, orders
              and deliveries are simulated.
            </p>
            <div className={styles.table} aria-hidden="true">
              <div data-roll>
                <Kadai />
              </div>
              <div data-roll>
                <Idli />
              </div>
              <div data-roll>
                <GulabJamun />
              </div>
            </div>
          </section>
        </ScrollScenes>
      </main>
    </div>
  );
}
