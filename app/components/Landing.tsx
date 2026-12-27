import Link from "next/link";
import { Arrow } from "./Arrow";
import styles from "./Landing.module.css";
import { Story } from "./Story";

export function Landing() {
  return (
    <div className={styles.page}>
      <header className={styles.bar}>
        <span className={styles.brand}>Twiggy Genie</span>
        <a href="#assistants">Order from Claude</a>
        <Link href="/login">Log in</Link>
      </header>

      <main>
        <Story />

        <section id="assistants" className={styles.assistants}>
          <h2>Or say it to Claude</h2>
          <div>
            <p>
              Twiggy works inside Claude, Cursor and any assistant that supports MCP. The same checks apply, and it
              still waits for your yes.
            </p>
            <p>Create an account, open Profile and copy your private token.</p>
          </div>
        </section>

        <section className={styles.end}>
          <img src="/story/table.webp" alt="Two people sharing dinner at home" loading="lazy" />
          <div>
            <h2>What are you hungry for?</h2>
            <Link href="/login?new=1" className={styles.button}>
              Start ordering
              <Arrow />
            </Link>
            <p>A contest project. Restaurants, orders and deliveries are simulated.</p>
          </div>
        </section>
      </main>
    </div>
  );
}
