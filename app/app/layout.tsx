import type { Metadata } from "next";
import { Geist, JetBrains_Mono, Instrument_Serif } from "next/font/google";
import "./globals.css";
import Providers from "@/components/Providers";
import Starfield from "@/components/landing/Starfield";
import Cursor from "@/components/landing/Cursor";

const grotesk = Geist({ variable: "--font-grotesk", subsets: ["latin"] });
const mono = JetBrains_Mono({ variable: "--font-mono-space", subsets: ["latin"] });
const display = Instrument_Serif({ variable: "--font-display", subsets: ["latin"], weight: "400", style: ["normal", "italic"] });

export const metadata: Metadata = {
  title: "Tripwire: know your tripwire",
  description: "Isolated-margin SOL perpetuals on Solana with a permissionless, event-driven liquidator. Devnet test funds only.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${grotesk.variable} ${mono.variable} ${display.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col"><Starfield /><Cursor /><Providers>{children}</Providers></body>
    </html>
  );
}
