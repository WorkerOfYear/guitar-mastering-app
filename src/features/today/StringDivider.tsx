import { useEffect, useRef, type ReactNode } from "react";
import { pluckEnergy, stringPath, type Pluck } from "@/lib/pluck";

const HEIGHT = 32;
const Y = HEIGHT / 2;
const REST_OPACITY = 0.28;

/**
 * A caption on a string of the background: it runs across the whole screen behind the cards
 * and shakes when the mouse crosses it or a finger touches it.
 */
export function StringDivider({ children }: { children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const line = useRef<SVGPathElement>(null);

  useEffect(() => {
    const box = root.current!;
    let width = 0;
    let pluck: Pluck | null = null;
    let last: { x: number; y: number } | null = null;
    let frame = 0;

    const draw = () => {
      const now = performance.now();
      const energy = pluck ? pluckEnergy(pluck, now) : 0;
      if (energy < 0.02) pluck = null;
      line.current?.setAttribute("d", stringPath(Y, width, pluck, now));
      line.current?.setAttribute("stroke-opacity", String(REST_OPACITY + (pluck ? 0.3 * energy : 0)));
      frame = pluck ? requestAnimationFrame(draw) : 0;
    };

    // The page's column is narrower than the screen; the string isn't.
    const fit = () => {
      width = document.documentElement.clientWidth;
      svg.current!.style.width = `${width}px`;
      svg.current!.style.left = `${-box.getBoundingClientRect().left}px`;
      if (!frame) draw();
    };
    const sizes = new ResizeObserver(fit);
    sizes.observe(document.documentElement);
    sizes.observe(box);
    fit();

    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const ring = (x: number, amp: number) => {
      pluck = { at: Math.min(width - 10, Math.max(10, x)), amp, start: performance.now() };
      if (!frame) frame = requestAnimationFrame(draw);
    };
    const down = (e: PointerEvent) => {
      const sy = box.getBoundingClientRect().top + Y;
      last = { x: e.clientX, y: e.clientY };
      if (box.contains(e.target as Node)) ring(e.clientX, e.clientY < sy ? 7 : -7);
    };
    const move = (e: PointerEvent) => {
      const { clientX: x, clientY: y } = e;
      const prev = last;
      last = { x, y };
      const sy = box.getBoundingClientRect().top + Y;
      if (!prev || prev.y === y || (prev.y - sy) * (y - sy) > 0) return;
      const at = prev.x + ((sy - prev.y) / (y - prev.y)) * (x - prev.x);
      ring(at, Math.min(9, 3 + Math.hypot(x - prev.x, y - prev.y) * 0.2) * Math.sign(y - prev.y));
    };
    const leave = () => (last = null);
    // A lifted finger is gone; a mouse stays where it was.
    const up = (e: PointerEvent) => e.pointerType !== "mouse" && leave();

    if (!still) {
      window.addEventListener("pointerdown", down, { passive: true });
      window.addEventListener("pointermove", move, { passive: true });
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", leave);
      document.addEventListener("pointerleave", leave);
    }
    return () => {
      sizes.disconnect();
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", leave);
      document.removeEventListener("pointerleave", leave);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div ref={root} className="relative flex select-none items-center justify-center text-xs text-muted" style={{ height: HEIGHT }}>
      <svg
        ref={svg}
        aria-hidden
        height={HEIGHT}
        // The string melts away towards the screen's edges and parts around the caption.
        className="pointer-events-none absolute top-0 -z-10 max-w-none overflow-visible [mask-image:linear-gradient(to_right,transparent,#000_22%,#000_calc(50%-3.25rem),transparent_calc(50%-2.25rem),transparent_calc(50%+2.25rem),#000_calc(50%+3.25rem),#000_78%,transparent)]"
      >
        <path ref={line} fill="none" stroke="var(--text)" strokeOpacity={REST_OPACITY} strokeWidth={1} />
      </svg>
      {children}
    </div>
  );
}
