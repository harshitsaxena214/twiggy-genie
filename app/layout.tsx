import "./globals.css";
import type { Metadata } from "next";
import { Anek_Latin } from "next/font/google";
import type { ReactNode } from "react";

const anek = Anek_Latin({ subsets: ["latin"], axes: ["wdth"], variable: "--font-anek", display: "swap" });

export const metadata: Metadata = {
  title: "Twiggy Genie: dinner in one sentence",
  description: "Order food safely by chatting.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN" className={anek.variable}>
      <body>{children}</body>
    </html>
  );
}
