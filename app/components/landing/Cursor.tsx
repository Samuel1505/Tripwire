"use client";
import { useEffect, useRef } from "react";
import { gsap } from "gsap";

// Lime ring + dot cursor for fine pointers only. The ring grows over links/buttons; real cursor stays visible for accessibility.
export default function Cursor() {
  const ring = useRef<HTMLDivElement>(null);
  const dot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!window.matchMedia("(pointer: fine)").matches) return;
    const rx = gsap.quickTo(ring.current, "x", { duration: 0.35, ease: "power3" }), ry = gsap.quickTo(ring.current, "y", { duration: 0.35, ease: "power3" });
    const dx = gsap.quickTo(dot.current, "x", { duration: 0.08 }), dy = gsap.quickTo(dot.current, "y", { duration: 0.08 });
    gsap.set([ring.current, dot.current], { opacity: 0 });
    const move = (e: PointerEvent) => { rx(e.clientX); ry(e.clientY); dx(e.clientX); dy(e.clientY); gsap.to([ring.current, dot.current], { opacity: 1, duration: 0.3, overwrite: "auto" }); };
    const over = (e: PointerEvent) => { const hot = !!(e.target as HTMLElement).closest("a,button,input,[data-magnet]"); gsap.to(ring.current, { scale: hot ? 1.9 : 1, duration: 0.3 }); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerover", over);
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerover", over); };
  }, []);
  return (
    <>
      <div ref={ring} aria-hidden className="pointer-events-none fixed left-0 top-0 z-50 -ml-[18px] -mt-[18px] h-9 w-9 rounded-full border border-accent/80 mix-blend-screen" />
      <div ref={dot} aria-hidden className="pointer-events-none fixed left-0 top-0 z-50 -ml-[3px] -mt-[3px] h-1.5 w-1.5 rounded-full bg-accent" />
    </>
  );
}
