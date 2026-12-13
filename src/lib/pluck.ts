// How a plucked string moves, for the strings drawn in the interface (the backdrop, the line on «Сегодня»).

/** A string at rest. Barely there: strings show around titles and between cards, so they must not compete with the text. */
export const STRING_OPACITY = 0.045;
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

// A page's own string asks the backdrop to hide the strings next to it, so the two don't mix.
let quietY: number | null = null;
let onQuiet: ((y: number | null) => void) | null = null;

/** Where the page's string is on the screen (px from the top), or null when there is none. */
export function setQuietY(y: number | null) {
  if (y === quietY) return;
  quietY = y;
  onQuiet?.(y);
}

/** The backdrop's side: called now and on every move. Returns the unsubscribe. */
export function watchQuietY(fn: (y: number | null) => void) {
  onQuiet = fn;
  fn(quietY);
  return () => {
    if (onQuiet === fn) onQuiet = null;
  };
}
