import { useEffect, useId, useRef, type ReactNode } from "react";
import { pluckEnergy, setQuietY, STRING_OPACITY, stringPath, type Pluck } from "@/lib/pluck";

const HEIGHT = 32;
const Y = HEIGHT / 2;
/** What the string gains along the cards: a little darker there than the backdrop's strings */
const CARDS_OPACITY = 0.09;
/** Over how many pixels it pales past the cards */
const TAPER = 64;

/**
 * A caption on a string of the background: it runs across the whole screen behind the cards
 * and shakes when the mouse crosses it or a finger touches it.
 */
export function StringDivider({ children }: { children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  // Two strokes of one string: the backdrop's own color across the screen and a darker one as wide as the cards.
  const lines = useRef<SVGGElement>(null);
  const body = useRef<SVGLinearGradientElement>(null);
  const bodyId = useId();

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
      const d = stringPath(Y, width, pluck, now);
      lines.current?.querySelectorAll("path").forEach((el, i) => {
        el.setAttribute("d", d);
        // A ringing string shows a little more, like the backdrop's.
        el.setAttribute("stroke-opacity", String((i ? CARDS_OPACITY : STRING_OPACITY) + (pluck ? 0.12 * energy : 0)));
      });
      frame = pluck ? requestAnimationFrame(draw) : 0;
    };

    // The page's column is narrower than the screen; the string isn't.
    const fit = () => {
      width = document.documentElement.clientWidth;
      svg.current!.style.width = `${width}px`;
      const { left, right } = box.getBoundingClientRect();
      svg.current!.style.left = `${-left}px`;
      body.current!.setAttribute("x2", String(width));
      [left - TAPER, left, right, right + TAPER].forEach((x, i) => body.current!.children[i].setAttribute("offset", String(Math.min(1, Math.max(0, x / width)))));
      if (!frame) draw();
      place();
    };
    const place = () => setQuietY(box.getBoundingClientRect().top + Y);
    const sizes = new ResizeObserver(fit);
    sizes.observe(document.documentElement);
    sizes.observe(box);
    // A card above opening or closing moves the string.
    if (box.parentElement) sizes.observe(box.parentElement);
    window.addEventListener("scroll", place, { passive: true });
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
      window.removeEventListener("scroll", place);
      setQuietY(null);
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
        // The string parts around the caption.
        className="pointer-events-none absolute top-0 -z-10 max-w-none overflow-visible [mask-image:linear-gradient(to_right,#000_calc(50%-3.25rem),transparent_calc(50%-2.25rem),transparent_calc(50%+2.25rem),#000_calc(50%+3.25rem))]"
      >
        <linearGradient ref={body} id={bodyId} gradientUnits="userSpaceOnUse" x1={0} y1={0} y2={0}>
          {[0, 1, 1, 0].map((o, i) => (
            <stop key={i} stopColor="var(--text)" stopOpacity={o} />
          ))}
        </linearGradient>
        <g ref={lines} fill="none" strokeWidth={1.2}>
          <path stroke="var(--text)" strokeOpacity={STRING_OPACITY} />
          <path stroke={`url(#${bodyId})`} strokeOpacity={CARDS_OPACITY} />
        </g>
      </svg>
      {children}
    </div>
  );
}
