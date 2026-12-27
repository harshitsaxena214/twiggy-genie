import "./globals.css";
import type { Metadata } from "next";
import { Hanken_Grotesk, Marcellus } from "next/font/google";
import type { ReactNode } from "react";

const display = Marcellus({ subsets: ["latin"], weight: "400", variable: "--font-display", display: "swap" });
const text = Hanken_Grotesk({ subsets: ["latin"], variable: "--font-text", display: "swap" });

export const metadata: Metadata = {
  title: "Twiggy Genie: dinner in one sentence",
  description: "Order food safely by chatting.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN" className={`${display.variable} ${text.variable}`}>
      <body>{children}</body>
    </html>
  );
}
