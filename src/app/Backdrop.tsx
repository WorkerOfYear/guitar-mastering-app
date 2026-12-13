import { useEffect, useRef } from "react";
import { pluckEnergy, stringPath, watchQuietY, type Pluck } from "@/lib/pluck";

// The app's background: faint strings and frets across the top of the screen, fading out downwards,
// over a soft accent glow. Fixed behind everything, never in the way of taps.
// With a mouse, a string the pointer crosses is plucked: it shakes where it was crossed and settles down.

const W = 400;
const H = 300;
const STRINGS = [0, 1, 2, 3, 4, 5];
const stringY = (s: number) => 60 + s * 28;
/** Fret wires across the width, closer together up the neck like on a guitar. */
const FRETS = Array.from({ length: 11 }, (_, n) => 12 + (376 * (1 - 0.88 ** n)) / (1 - 0.88 ** 10));

// Barely there: the strings show around titles and between cards, so they must not compete with the text.
const REST_OPACITY = 0.045;
const FRET_OPACITY = 0.03;
/** How far from a page's own string the backdrop's strings stay hidden, px */
const QUIET = 64;

export function Backdrop() {
  const lines = useRef<(SVGPathElement | null)[]>([]);
  const strings = useRef<SVGSVGElement>(null);

  // The layer starts at the top of the screen, so screen pixels are its own.
  useEffect(
    () =>
      watchQuietY((y) => {
        const mask =
          y === null ? "" : `linear-gradient(#000 ${y - QUIET - 24}px, transparent ${y - QUIET}px, transparent ${y + QUIET}px, #000 ${y + QUIET + 24}px)`;
        strings.current?.style.setProperty("mask-image", mask);
        strings.current?.style.setProperty("-webkit-mask-image", mask);
      }),
    [],
  );

  useEffect(() => {
    // Only with a real mouse, and not for people who asked the system for less motion.
    if (!window.matchMedia?.("(hover: hover) and (pointer: fine)").matches) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const plucks: (Pluck | null)[] = STRINGS.map(() => null);
    let last: { x: number; y: number } | null = null;
    let frame = 0;

    const draw = () => {
      const now = performance.now();
      let ringing = false;
      STRINGS.forEach((s) => {
        const p = plucks[s];
        const el = lines.current[s];
        if (!el) return;
        const energy = p ? pluckEnergy(p, now) : 0;
        if (p && energy < 0.02) plucks[s] = null;
        else if (p) ringing = true;
        el.setAttribute("d", stringPath(stringY(s), W, plucks[s], now));
        // A ringing string shows a little more, then fades back with its swing.
        el.setAttribute("stroke-opacity", String(REST_OPACITY + 0.18 * energy * Math.min(1, Math.abs(p?.amp ?? 0) / 4)));
      });
      frame = ringing ? requestAnimationFrame(draw) : 0;
    };

    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      // Board units: the layer spans the width and the top 60% of the screen, stretched.
      const x = (e.clientX / window.innerWidth) * W;
      const y = (e.clientY / (window.innerHeight * 0.6)) * H;
      const prev = last;
      last = { x, y };
      if (!prev || Math.min(prev.y, y) > H) return;
      const speed = Math.hypot(x - prev.x, y - prev.y);
      for (const s of STRINGS) {
        const sy = stringY(s);
        if ((prev.y - sy) * (y - sy) > 0 || prev.y === y) continue;
        // Where the pointer crossed it, kept off the very ends so the triangle has a peak.
        const at = Math.min(W - 10, Math.max(10, prev.x + ((sy - prev.y) / (y - prev.y)) * (x - prev.x)));
        plucks[s] = { at, amp: Math.min(6, 1.5 + speed * 0.25) * Math.sign(y - prev.y), start: performance.now() };
      }
      if (!frame && plucks.some(Boolean)) frame = requestAnimationFrame(draw);
    };
    const leave = () => (last = null);

    window.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerleave", leave);
    return () => {
      window.removeEventListener("pointermove", move);
      document.removeEventListener("pointerleave", leave);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-x-0 top-0 -z-10 h-[60vh] [mask-image:linear-gradient(#000_10%,transparent_65%)]"
      style={{ background: "radial-gradient(70% 55% at 50% 0%, color-mix(in oklab, var(--accent) 12%, transparent), transparent 75%)" }}
    >
      <svg ref={strings} className="absolute inset-0" width="100%" height="100%" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <g stroke="var(--text)" fill="none">
          {STRINGS.map((s) => (
            <path
              key={s}
              ref={(el) => {
                lines.current[s] = el;
              }}
              d={stringPath(stringY(s), W, null, 0)}
              strokeOpacity={REST_OPACITY}
              strokeWidth={0.6 + s * 0.3}
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </g>
      </svg>
      <svg className="absolute inset-0" width="100%" height="100%" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <g stroke="var(--text)" strokeOpacity={FRET_OPACITY} strokeWidth={1.5}>
          {FRETS.map((x) => (
            <line key={x} x1={x} x2={x} y1={48} y2={212} vectorEffect="non-scaling-stroke" />
          ))}
        </g>
      </svg>
    </div>
  );
}
