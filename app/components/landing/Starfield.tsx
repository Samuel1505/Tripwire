"use client";
import { useEffect, useRef } from "react";

// Procedural starfield (no image assets). Three depth layers; stars stretch into streaks with scroll velocity (warp),
// shift with the mouse (parallax), and a shooting star crosses now and then. Scroll is only read, never written.
export default function Starfield() {
  const ref = useRef<HTMLCanvasElement>(null);
  const nebula = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0, h = 0, raf = 0, shoot: { x: number; y: number; vx: number; vy: number; life: number } | null = null, nextShoot = 1.5;
    let lastY = window.scrollY, vel = 0, mx = 0, my = 0, tmx = 0, tmy = 0;
    type Star = { x: number; y: number; z: number; r: number; tw: number; hue: number };
    let stars: Star[] = [];
    const seed = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth; h = window.innerHeight;
      canvas.width = w * dpr; canvas.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.round((w * h) / 2600);
      stars = Array.from({ length: n }, () => ({ x: Math.random() * w, y: Math.random() * h, z: Math.pow(Math.random(), 1.6), r: Math.random() * 1.5 + 0.3, tw: Math.random() * 6.28, hue: Math.random() }));
    };
    seed();
    const onMove = (e: PointerEvent) => { tmx = e.clientX / w - 0.5; tmy = e.clientY / h - 0.5; };
    let t0 = performance.now();
    const frame = (now: number) => {
      const dt = Math.min((now - t0) / 1000, 0.05); t0 = now;
      const sy = window.scrollY;
      vel += ((sy - lastY) / Math.max(dt, 0.001) - vel) * 0.12; lastY = sy; // smoothed px/s
      mx += (tmx - mx) * 0.05; my += (tmy - my) * 0.05;
      const streak = reduce ? 0 : Math.min(Math.abs(vel) * 0.018, 90);
      ctx.clearRect(0, 0, w, h);
      for (const s of stars) {
        const depth = 0.12 + s.z * 0.88;
        const x = (((s.x - mx * 60 * depth) % w) + w) % w;
        const y = (((s.y - sy * depth * 0.4 - my * 40 * depth) % h) + h) % h;
        const a = 0.3 + 0.7 * s.z * (reduce ? 1 : 0.65 + 0.35 * Math.sin(now / 900 + s.tw));
        const col = s.z > 0.97 ? "255,79,31" : "236,231,218";
        const rr = s.r * (0.55 + depth * 0.7);
        if (streak > 2) {
          ctx.strokeStyle = `rgba(${col},${(a * 0.85).toFixed(3)})`; ctx.lineWidth = rr;
          const len = streak * depth * Math.sign(vel || 1);
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - len); ctx.stroke();
        } else {
          ctx.fillStyle = `rgba(${col},${a.toFixed(3)})`; ctx.beginPath(); ctx.arc(x, y, rr, 0, 6.283); ctx.fill();
        }
      }
      if (!reduce) {
        nextShoot -= dt;
        if (!shoot && nextShoot <= 0) { shoot = { x: w * (0.35 + Math.random() * 0.65), y: -20, vx: -w * 0.45, vy: h * 0.6, life: 1 }; nextShoot = 4 + Math.random() * 5; }
        if (shoot) {
          shoot.x += shoot.vx * dt; shoot.y += shoot.vy * dt; shoot.life -= dt * 0.8;
          const tx = shoot.x - shoot.vx * 0.22, ty = shoot.y - shoot.vy * 0.22;
          const g = ctx.createLinearGradient(shoot.x, shoot.y, tx, ty);
          g.addColorStop(0, `rgba(255,79,31,${Math.max(shoot.life, 0)})`); g.addColorStop(1, "rgba(255,79,31,0)");
          ctx.strokeStyle = g; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(shoot.x, shoot.y); ctx.lineTo(tx, ty); ctx.stroke();
          if (shoot.life <= 0 || shoot.y > h + 40) shoot = null;
        }
      }
      if (nebula.current) nebula.current.style.transform = `translate3d(${-mx * 50}px, ${-sy * 0.08 - my * 30}px, 0) scale(1.15)`;
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    window.addEventListener("resize", seed); window.addEventListener("pointermove", onMove);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", seed); window.removeEventListener("pointermove", onMove); };
  }, []);
  return (
    <>
      <div aria-hidden className="pointer-events-none fixed inset-0 -z-20 overflow-hidden bg-[#0b0c0a]">
        <div ref={nebula} className="absolute -inset-[10%] will-change-transform" style={{ background: "radial-gradient(1000px 700px at 75% 20%, rgba(236,231,218,.045), transparent 65%)" }} />
        <div className="absolute inset-0" style={{ background: "radial-gradient(ellipse at center, transparent 40%, rgba(5,6,5,.8) 100%)" }} />
      </div>
      <div aria-hidden className="pointer-events-none fixed inset-0 -z-[5] opacity-[.07] mix-blend-screen" style={{ backgroundImage: "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")" }} />
      <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 -z-10 h-full w-full" />
    </>
  );
}
