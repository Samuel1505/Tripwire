"use client";
import Link from "next/link";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";

// the wallet button renders differently on server and client; load it client-side only
const WalletMultiButton = dynamic(async () => (await import("@solana/wallet-adapter-react-ui")).WalletMultiButton, { ssr: false, loading: () => <span className="inline-block h-11 w-40" /> });

/** One header for every page: same brand mark, same nav; the right slot is the wallet on app pages and the CTA on the landing page. */
export default function SiteHeader() {
  const path = usePathname();
  const app = path.startsWith("/trade");
  return (
    <header className="fixed inset-x-0 top-0 z-30 border-b border-[#ece7da]/5 bg-[#0b0c0a]/80 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[88rem] items-center gap-6 px-6 py-3">
        <Link href="/" className="eyebrow flex items-center gap-3 text-[#ece7da]"><span aria-hidden className="inline-block h-4 w-4 rotate-45 border-2 border-accent" />Tripwire</Link>
        <nav className="mx-auto hidden gap-10 text-sm text-[#ece7da]/60 md:flex">
          <Link href="/#tripwire" className="hover:text-[#ece7da]">The tripwire</Link>
          <Link href="/#proof" className="hover:text-[#ece7da]">Proving ground</Link>
          <Link href="/#why" className="hover:text-[#ece7da]">Why Solana</Link>
          <Link href="/trade" className={app ? "text-accent" : "hover:text-[#ece7da]"}>Trade</Link>
        </nav>
        {app ? <div className="ml-auto md:ml-0"><WalletMultiButton /></div>
          : <Link href="/trade" className="eyebrow ml-auto rounded-full border border-accent/60 px-5 py-3 text-accent transition hover:bg-accent hover:text-black md:ml-0">Open the app ↗</Link>}
      </div>
    </header>
  );
}
