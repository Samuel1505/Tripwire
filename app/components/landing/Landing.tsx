"use client";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Starfield from "./Starfield";
import Cursor from "./Cursor";
import TripwireCalc from "./TripwireCalc";
import { EVIDENCE } from "@/lib/evidence";
import { GITHUB_URL } from "@/lib/config";

const PATH_D = "M0,110 C90,95 150,150 240,140 S380,175 450,205 S560,215 620,262 S730,330 800,350";
const LINE_Y = 250; // y of the tripwire line in the SVG viewBox

const secs = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

export default function Landing() {
  const root = useRef<HTMLDivElement>(null);
  const cleanupRef = useRef<() => void>(() => {});

  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ctx = gsap.context(() => {
      if (reduce) return; // content is fully visible without animation
      // hero headline: lines rise out of their masks
      gsap.from(".hero-line > span", { yPercent: 110, duration: 1.1, ease: "power4.out", stagger: 0.12, delay: 0.1 });
      gsap.from(".hero-fade", { opacity: 0, y: 24, duration: 0.9, ease: "power2.out", stagger: 0.1, delay: 0.6 });
      gsap.to(".hero-copy", { yPercent: -12, opacity: 0.2, ease: "none", scrollTrigger: { trigger: ".hero", start: "top top", end: "bottom top", scrub: true } });

      // scroll progress bar + velocity-driven marquee
      const bar = root.current!.querySelector<HTMLElement>("#progress")!;
      const tracks = gsap.utils.toArray<HTMLElement>(".marquee-track");
      let vel = 0, mx = 0;
      ScrollTrigger.create({ start: 0, end: "max", onUpdate: (self) => { gsap.set(bar, { scaleX: self.progress }); vel = self.getVelocity(); } });
      const tick = () => {
        mx -= 0.6 + Math.min(Math.abs(vel) / 250, 14);
        tracks.forEach((t) => { const half = t.scrollWidth / 2; gsap.set(t, { x: ((mx % half) - half) % half }); });
        vel *= 0.92;
      };
      gsap.ticker.add(tick);

      // count-up of the measured numbers
      root.current!.querySelectorAll<HTMLElement>("[data-count]").forEach((el) => {
        const o = { v: 0 }; const to = Number(el.dataset.count);
        gsap.to(o, { v: to, duration: 1.8, ease: "power3.out", delay: 0.9, onUpdate: () => { el.textContent = String(Math.round(o.v)); } });
      });

      // hero laser: a lime tripwire sweeps across the hero, then flashes where it "trips"
      gsap.timeline({ delay: 1.4 })
        .fromTo("#laser", { scaleX: 0, opacity: 1, transformOrigin: "0 50%" }, { scaleX: 1, duration: 1.1, ease: "power3.inOut" })
        .to("#laser", { opacity: 0.25, duration: 0.6 }, ">-0.1")
        .fromTo("#laser-flash", { opacity: 0, scale: 0.2 }, { opacity: 1, scale: 1, duration: 0.25, ease: "power2.out" }, "<-0.5")
        .to("#laser-flash", { opacity: 0, scale: 3, duration: 0.8, ease: "power2.out" }, ">");

      // hero card 3D tilt + magnetic CTAs
      const card = root.current!.querySelector<HTMLElement>("#tilt");
      const onTilt = (e: PointerEvent) => {
        if (!card) return; const r = card.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width - 0.5, py = (e.clientY - r.top) / r.height - 0.5;
        gsap.to(card, { rotateY: px * 14, rotateX: -py * 14, transformPerspective: 900, duration: 0.5, ease: "power2.out" });
      };
      const offTilt = () => card && gsap.to(card, { rotateX: 0, rotateY: 0, duration: 0.8, ease: "elastic.out(1,0.5)" });
      card?.addEventListener("pointermove", onTilt); card?.addEventListener("pointerleave", offTilt);
      const magnets = gsap.utils.toArray<HTMLElement>("[data-magnet]");
      const cleanups = magnets.map((m) => {
        const mv = (e: PointerEvent) => { const r = m.getBoundingClientRect(); gsap.to(m, { x: (e.clientX - (r.left + r.width / 2)) * 0.3, y: (e.clientY - (r.top + r.height / 2)) * 0.4, duration: 0.4, ease: "power3.out" }); };
        const lv = () => gsap.to(m, { x: 0, y: 0, duration: 0.7, ease: "elastic.out(1,0.4)" });
        m.addEventListener("pointermove", mv); m.addEventListener("pointerleave", lv);
        return () => { m.removeEventListener("pointermove", mv); m.removeEventListener("pointerleave", lv); };
      });
      cleanupRef.current = () => { gsap.ticker.remove(tick); card?.removeEventListener("pointermove", onTilt); card?.removeEventListener("pointerleave", offTilt); cleanups.forEach((c) => c()); };

      // generic reveal for any block marked data-reveal
      gsap.utils.toArray<HTMLElement>("[data-reveal]").forEach((el) => {
        gsap.from(el, { opacity: 0, y: 40, duration: 0.9, ease: "power2.out", scrollTrigger: { trigger: el, start: "top 85%", toggleActions: "play none none reverse" } });
      });
      gsap.utils.toArray<HTMLElement>(".section-title").forEach((el) => {
        gsap.from(el.querySelectorAll(".mask-line > span"), { yPercent: 110, duration: 1, ease: "power4.out", stagger: 0.1, scrollTrigger: { trigger: el, start: "top 80%", toggleActions: "play none none reverse" } });
      });

      // pinned scene: price falls along a path, crosses the tripwire, gets liquidated
      const path = root.current!.querySelector<SVGPathElement>("#price-path")!;
      const dot = root.current!.querySelector<SVGCircleElement>("#price-dot")!;
      const line = root.current!.querySelector<SVGLineElement>("#trip-line")!;
      const hit = root.current!.querySelector<HTMLElement>("#hit")!;
      const quote = root.current!.querySelector<HTMLElement>("#scene-price")!;
      const len = path.getTotalLength();
      let cross = 0.7;
      for (let p = 0; p <= 1; p += 0.002) if (path.getPointAtLength(p * len).y >= LINE_Y) { cross = p; break; }
      path.style.strokeDasharray = `${len}`; path.style.strokeDashoffset = `${len}`;
      const state = { p: 0 };
      let wasCrossed = false;
      const svg = path.ownerSVGElement!, card2 = root.current!.querySelector<HTMLElement>("#scene-card")!;
      const boom = (x: number, y: number) => {
        // one-shot liquidation burst: red particles from the crossing point, card shake and flash
        for (let i = 0; i < 26; i++) {
          const c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
          c.setAttribute("cx", `${x}`); c.setAttribute("cy", `${y}`); c.setAttribute("r", `${1.5 + Math.random() * 3}`); c.setAttribute("fill", i % 3 ? "#ff4f1f" : "#ece7da");
          svg.appendChild(c);
          const a = Math.random() * 6.283, d = 40 + Math.random() * 120;
          gsap.to(c, { x: Math.cos(a) * d, y: Math.sin(a) * d - 20, opacity: 0, duration: 0.9 + Math.random() * 0.6, ease: "power3.out", onComplete: () => c.remove() });
        }
        gsap.fromTo(card2, { x: -9 }, { x: 0, duration: 0.7, ease: "elastic.out(1,0.25)" });
        gsap.fromTo(card2, { boxShadow: "0 0 0 1px rgba(255,79,31,.9), 0 0 80px rgba(255,79,31,.45)" }, { boxShadow: "0 0 0 1px rgba(255,255,255,0.09), 0 0 0 rgba(255,79,31,0)", duration: 1.2, ease: "power2.out" });
      };
      gsap.timeline({ scrollTrigger: { trigger: ".scene", start: "top top", end: "+=140%", scrub: 0.6, pin: true } })
        .to(state, {
          p: 1, ease: "none", duration: 1,
          onUpdate: () => {
            const pt = path.getPointAtLength(state.p * len);
            path.style.strokeDashoffset = `${len * (1 - state.p)}`;
            dot.setAttribute("cx", `${pt.x}`); dot.setAttribute("cy", `${pt.y}`);
            const crossed = state.p >= cross;
            if (crossed !== wasCrossed) { wasCrossed = crossed; if (crossed) boom(pt.x, pt.y); }
            line.style.stroke = crossed ? "#ff4f1f" : "rgba(236,231,218,.55)";
            dot.style.fill = crossed ? "#ff4f1f" : "#ece7da";
            hit.style.opacity = crossed ? "1" : "0"; hit.style.transform = crossed ? "none" : "translateY(14px)";
            quote.textContent = `$${(150 - (pt.y - 110) * 0.12).toFixed(2)}`; // illustrative scale only
          },
        });
    }, root);
    return () => { cleanupRef.current(); ctx.revert(); };
  }, []);

  return (
    <div ref={root} className="relative text-[#ece7da]">
      <Starfield />
      <Cursor />
      <div id="progress" aria-hidden className="fixed inset-x-0 top-0 z-40 h-[2px] origin-left scale-x-0 bg-accent " />

      <header className="fixed inset-x-0 top-0 z-30 border-b border-[#ece7da]/5 bg-[#0b0c0a]/80 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[88rem] items-center gap-6 px-6 py-4">
          <Link href="/" className="eyebrow flex items-center gap-3 text-[#ece7da]"><span aria-hidden className="inline-block h-4 w-4 rotate-45 border-2 border-accent" />Tripwire</Link>
          <nav className="mx-auto hidden gap-10 text-sm text-[#ece7da]/60 md:flex">
            <a href="#tripwire" className="hover:text-[#ece7da]">The tripwire</a>
            <a href="#calc" className="hover:text-[#ece7da]">Your line</a>
            <a href="#proof" className="hover:text-[#ece7da]">Proving ground</a>
            <a href="#why" className="hover:text-[#ece7da]">Why Solana</a>
          </nav>
          <Link href="/trade" className="eyebrow ml-auto rounded-full border border-accent/60 px-5 py-3 text-accent transition hover:bg-accent hover:text-black md:ml-0">Open the app ↗</Link>
        </div>
      </header>

      {/* HERO */}
      <section className="hero relative flex min-h-screen overflow-hidden items-center px-6 pt-24 sm:px-[8vw]">
        <div aria-hidden id="laser" className="pointer-events-none absolute left-0 right-0 top-[63%] h-px bg-gradient-to-r from-transparent via-accent to-accent" style={{ opacity: 0 }} />
        <div aria-hidden id="laser-flash" className="pointer-events-none absolute right-[6vw] top-[63%] h-24 w-24 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(255,79,31,.9),transparent_65%)]" style={{ opacity: 0 }} />
        <div className="hero-copy max-w-4xl">
          <div className="eyebrow hero-fade text-accent">Solana × Pyth · isolated-margin perps · devnet</div>
          <h1 className="mt-8 text-[clamp(3.2rem,9vw,8rem)] font-medium leading-[0.95] tracking-tight">
            <span className="mask-line hero-line"><span>Know your</span></span>
            <span className="mask-line hero-line laser-text"><span>tripwire.</span></span>
          </h1>
          <p className="hero-fade mt-8 text-2xl text-[#ece7da] sm:text-3xl">Leverage with the line drawn in advance.</p>
          <p className="hero-fade mt-6 max-w-xl text-lg leading-relaxed text-[#ece7da]/55">
            Open a 2–10x SOL long or short. See the exact price that liquidates you before you click. When a position crosses it, anyone can liquidate it, and the program re-reads the Pyth price on-chain before it lets them.
          </p>
          <div className="hero-fade mt-10 flex flex-wrap items-center gap-8">
            <Link data-magnet href="/trade" className="rounded-full bg-accent px-8 py-4 text-lg font-medium text-black transition hover:brightness-110">Open the app →</Link>
            <a href="#proof" className="eyebrow text-[#ece7da]/60 hover:text-[#ece7da]">See the proof →</a>
          </div>
        </div>
        <aside id="tilt" className="glass hero-fade absolute right-[8vw] top-1/2 hidden w-[26rem] -translate-y-[40%] p-7 xl:block" aria-label="Measured liquidations">
          <div className="eyebrow flex justify-between text-[#ece7da]/50"><span>Measured liquidations</span><span className="text-[#9dbf8e]">● devnet</span></div>
          <div className="mt-5 border-t border-[#ece7da]/10 pt-5 font-mono text-4xl text-accent"><span data-count={EVIDENCE.liquidated}>{EVIDENCE.liquidated}</span><span className="text-[#ece7da]/40"> / {EVIDENCE.trails}</span></div>
          <div className="mt-1 text-sm text-[#ece7da]/55">trails ended in a successful liquidation</div>
          <dl className="mt-5 space-y-3 border-t border-[#ece7da]/10 pt-5 text-sm">
            <div className="flex justify-between"><dt className="text-[#ece7da]/55">price move → liquidator saw it (p50)</dt><dd className="font-mono">{secs(EVIDENCE.rows[0].detectP50)}</dd></div>
            <div className="flex justify-between"><dt className="text-[#ece7da]/55">price move → liquidated (p50)</dt><dd className="font-mono">{secs(EVIDENCE.rows[0].confirmP50)}</dd></div>
          </dl>
          <p className="mt-5 border-t border-[#ece7da]/10 pt-4 text-xs text-[#ece7da]/40">Demo-oracle market, public devnet RPC. <a href="#proof" className="underline">Method and caveats</a></p>
        </aside>
        <div className="eyebrow absolute bottom-8 left-1/2 -translate-x-1/2 text-center text-[#ece7da]/40">Scroll<div className="mx-auto mt-3 h-10 w-px bg-accent/60" /></div>
      </section>


      {/* MARQUEE */}
      <div aria-hidden className="overflow-hidden border-y border-[#ece7da]/10 py-5">
        <div className="marquee-track eyebrow flex w-max whitespace-nowrap text-[#ece7da]/35">
          {[0, 1].map((k) => (
            <div key={k} className="flex gap-12 pr-12">
              {["Price crosses the line", "Anyone can liquidate", "Program re-checks Pyth", "Healthy positions revert", "Know your tripwire"].map((t) => <span key={t} className="flex items-center gap-12">{t}<span className="text-accent">◆</span></span>)}
            </div>
          ))}
        </div>
      </div>

      {/* PINNED SCENE */}
      <section id="tripwire" className="scene relative flex h-screen items-center px-6 sm:px-[8vw]">
        <div className="grid w-full items-center gap-10 lg:grid-cols-[1fr_1.3fr]">
          <div className="section-title">
            <div className="eyebrow text-[#ece7da]/50"><span className="text-accent">01</span>  The tripwire</div>
            <h2 className="mt-6 text-[clamp(2.4rem,5.5vw,5rem)] font-medium leading-[1.02]">
              <span className="mask-line"><span>A price line.</span></span>
              <span className="mask-line"><span>A trigger anyone</span></span>
              <span className="mask-line laser-text"><span>can pull.</span></span>
            </h2>
            <p className="mt-6 max-w-md text-[#ece7da]/55">Scroll. When price crosses the line, the liquidation instruction re-checks the live oracle on-chain. If the position is healthy, it reverts.</p>
          </div>
          <div id="scene-card" className="glass p-4 sm:p-6">
            <div className="eyebrow flex justify-between text-[#ece7da]/50"><span>SOL-USD · illustration</span><span id="scene-price" className="font-mono text-[#ece7da]">$150.00</span></div>
            <svg viewBox="0 0 800 400" className="mt-4 w-full" role="img" aria-label="Illustration of a price path crossing a liquidation line">
              <line id="trip-line" x1="0" x2="800" y1={LINE_Y} y2={LINE_Y} stroke="rgba(236,231,218,.55)" strokeWidth="1.5" strokeDasharray="6 8" />
              <text x="12" y={LINE_Y - 10} fill="rgba(255,255,255,.5)" fontSize="13" fontFamily="var(--font-mono-space)" letterSpacing="3">LIQUIDATION PRICE</text>
              <path d={PATH_D} fill="none" stroke="rgba(255,255,255,.12)" strokeWidth="2" />
              <path id="price-path" d={PATH_D} fill="none" stroke="#ece7da" strokeWidth="2.5" strokeLinecap="round" />
              <circle id="price-dot" cx="0" cy="110" r="7" fill="#ece7da" />
            </svg>
            <div id="hit" className="eyebrow mt-2 rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-danger transition-all duration-300" style={{ opacity: 0, transform: "translateY(14px)" }}>
              Crossed · liquidate() re-reads Pyth on-chain · healthy positions revert
            </div>
            <p className="mt-3 text-xs text-[#ece7da]/35">Schematic, not live data. Price scale is illustrative.</p>
          </div>
        </div>
      </section>

      {/* CALCULATOR */}
      <section id="calc" className="px-6 py-32 sm:px-[8vw]">
        <div className="grid items-center gap-12 lg:grid-cols-2">
          <div className="section-title">
            <div className="eyebrow text-[#ece7da]/50"><span className="text-accent">02</span>  Your line</div>
            <h2 className="mt-6 text-[clamp(2.4rem,5.5vw,5rem)] font-medium leading-[1.02]">
              <span className="mask-line"><span>Every position</span></span>
              <span className="mask-line"><span>shows its</span></span>
              <span className="mask-line laser-text"><span>exit price.</span></span>
            </h2>
            <p className="mt-6 max-w-md text-[#ece7da]/55">Integer math, rounded against the trader so the number you see is never kinder than the program&apos;s. The calculator runs the same code as the trade preview.</p>
          </div>
          <div data-reveal><TripwireCalc /></div>
        </div>
      </section>

      {/* PROOF */}
      <section id="proof" className="px-6 py-32 sm:px-[8vw]">
        <div className="section-title">
          <div className="eyebrow text-[#ece7da]/50"><span className="text-accent">03</span>  Proving ground</div>
          <h2 className="mt-6 text-[clamp(2.4rem,5.5vw,5rem)] font-medium leading-[1.02]">
            <span className="mask-line"><span>Measured,</span></span>
            <span className="mask-line laser-text"><span>not promised.</span></span>
          </h2>
        </div>
        <div data-reveal className="glass mt-12 overflow-x-auto p-6 sm:p-8">
          <table className="w-full min-w-[34rem] text-left text-sm">
            <thead className="eyebrow text-[#ece7da]/45"><tr><th className="pb-4 font-normal">Liquidator mode</th><th className="pb-4 font-normal">Saw the move (p50)</th><th className="pb-4 font-normal">Liquidated (p50)</th><th className="pb-4 font-normal">Slots (p50)</th></tr></thead>
            <tbody className="font-mono">
              {EVIDENCE.rows.map((r) => (
                <tr key={r.mode} className="border-t border-[#ece7da]/10"><td className="py-4 font-sans text-[#ece7da]">{r.mode}</td><td>{secs(r.detectP50)}</td><td className="text-accent">{secs(r.confirmP50)}</td><td>{r.slotsP50}</td></tr>
              ))}
            </tbody>
          </table>
          <p className="mt-6 text-xs leading-relaxed text-[#ece7da]/45">
            {EVIDENCE.note}. {EVIDENCE.liquidated} of {EVIDENCE.trails} trails liquidated; the <span className="font-mono">liquidate</span> instruction used about {EVIDENCE.cuLiquidate.toLocaleString("en-US")} compute units. These runs used the controlled <b>demo-oracle</b> market because real SOL will not move 5% on demand; no liquidation on the real-Pyth market has been observed yet. Source CSVs and the join script are in the repo under <span className="font-mono">evidence/</span>.
          </p>
        </div>
      </section>

      {/* WHY SOLANA */}
      <section id="why" className="px-6 py-32 sm:px-[8vw]">
        <div className="section-title">
          <div className="eyebrow text-[#ece7da]/50"><span className="text-accent">04</span>  Why Solana</div>
          <h2 className="mt-6 text-[clamp(2.4rem,5.5vw,5rem)] font-medium leading-[1.02]">
            <span className="mask-line"><span>Built for a</span></span>
            <span className="mask-line laser-text"><span>race to liquidate.</span></span>
          </h2>
        </div>
        <div className="mt-12 grid gap-4 md:grid-cols-3">
          {[
            ["Cheap, fast trigger", "A liquidation is one small instruction. Fast slots and low fees let anyone run a liquidator, not just a funded few."],
            ["Native oracle", "Prices come from Pyth accounts the program reads itself, with a staleness check on every call, so the chain, not the bot, decides."],
            ["Permissionless by design", "The bot is only a trigger. Run your own: the program accepts any signer and rejects any liquidation of a healthy position."],
          ].map(([t, d]) => (
            <div key={t} data-reveal className="glass p-7"><div className="eyebrow text-accent">{t}</div><p className="mt-4 text-[#ece7da]/60">{d}</p></div>
          ))}
        </div>
      </section>

      {/* CTA + disclosure */}
      <section className="px-6 pb-24 pt-16 text-center sm:px-[8vw]">
        <h2 data-reveal className="text-[clamp(2.6rem,7vw,6rem)] font-medium leading-none">Draw the line. <span className="laser-text-inline">Then trade it.</span></h2>
        <Link data-reveal data-magnet href="/trade" className="mt-10 inline-block rounded-full bg-accent px-10 py-4 text-lg font-medium text-black hover:brightness-110">Open the app →</Link>
        <p className="mx-auto mt-16 max-w-3xl text-xs leading-relaxed text-[#ece7da]/40">
          Devnet only. Collateral is a test token, not real USDC, and no real funds are involved. The program is unaudited. The &ldquo;demo oracle&rdquo; market uses a publicly settable price (bounded $50–$300) so liquidations can be shown on demand; the other market reads the real Pyth SOL/USD feed.
          {GITHUB_URL && <> <a className="underline" href={GITHUB_URL} target="_blank" rel="noreferrer">Source code</a>.</>}
        </p>
      </section>
    </div>
  );
}
