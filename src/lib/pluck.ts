// How a plucked string moves, for the strings drawn in the interface (the backdrop, the line on «Сегодня»).

/** How long a pluck rings, seconds (amplitude falls by e each DECAY) */
const DECAY = 0.45;
/** Visible wobbles per second */
const WOBBLE = 9;

export interface Pluck {
  /** Where along the string, in the drawing's units */
  at: number;
  /** Size of the swing, same units */
  amp: number;
  start: number;
}

/** What is left of the swing: 1 at the pluck, then fading to 0. */
export const pluckEnergy = (p: Pluck, now: number) => Math.exp(-Math.max(0, now - p.start) / 1000 / DECAY);

/** A string of the given width: straight at rest; plucked, a triangle peaking at the pluck, swinging and dying away. */
export function stringPath(y: number, width: number, p: Pluck | null, now: number) {
  if (!p) return `M0 ${y} L${width} ${y}`;
  const t = Math.max(0, now - p.start) / 1000;
  const swing = p.amp * pluckEnergy(p, now) * Math.cos(2 * Math.PI * WOBBLE * t);
  const pts: string[] = [];
  for (let i = 0; i <= 40; i++) {
    const x = (i / 40) * width;
    const shape = x < p.at ? x / p.at : (width - x) / (width - p.at);
    pts.push(`${x.toFixed(1)} ${(y + swing * shape).toFixed(2)}`);
  }
  return `M${pts.join(" L")}`;
}
