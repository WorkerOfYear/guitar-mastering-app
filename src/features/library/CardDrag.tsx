import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import { haptic } from "@/app/telegram";
import { shelfIcon } from "@/components/ui/icons";
import { shelfOf } from "@/lib/shelves";
import { cn } from "@/lib/utils";
import { useShelves } from "@/store/data";
import type { Item } from "@/shared/types";

/** How long a finger rests on a card before it comes off the list; moving earlier scrolls as usual. */
const HOLD_MS = 350;
/** A mouse drags right away, once it has clearly moved. */
const MOUSE_SLOP = 6;
const TOUCH_SLOP = 10;

interface Drag {
  item: Item;
  /** The section under the pointer */
  over: string | null;
}

/**
 * Dragging a card onto a section. `list` is the element around the cards, `handlers` go on each card, `overlay` into
 * the page. The sections show in a panel at the top of the screen, so they are in reach from anywhere in a long list.
 */
export function useCardDrag(onDrop: (item: Item, shelfId: string) => void) {
  const list = useRef<HTMLDivElement>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const at = useRef({ x: 0, y: 0 });
  const lifted = useRef(false);
  const touching = useRef(false);
  const stop = useRef<(() => void) | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);

  useEffect(() => {
    const el = list.current;
    // With a card in hand the finger must not scroll the page. Safari only honours a listener that was there before the touch.
    const hold = (e: TouchEvent) => lifted.current && e.cancelable && e.preventDefault();
    // A long press on a link would open the browser's own menu and take the touch away.
    const menu = (e: Event) => touching.current && e.preventDefault();
    el?.addEventListener("touchmove", hold, { passive: false });
    el?.addEventListener("contextmenu", menu);
    return () => {
      el?.removeEventListener("touchmove", hold);
      el?.removeEventListener("contextmenu", menu);
      stop.current?.();
    };
  }, []);

  const start = (e: ReactPointerEvent, item: Item) => {
    if (!e.isPrimary || e.button !== 0 || stop.current) return;
    const touch = e.pointerType !== "mouse";
    const from = { x: e.clientX, y: e.clientY };
    const id = e.pointerId;
    at.current = from;
    touching.current = touch;
    let over: string | null = null;

    const lift = () => {
      lifted.current = true;
      haptic();
      setDrag({ item, over: null });
    };
    const timer = touch ? window.setTimeout(lift, HOLD_MS) : 0;
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      at.current = { x: ev.clientX, y: ev.clientY };
      if (!lifted.current) {
        const far = Math.hypot(ev.clientX - from.x, ev.clientY - from.y);
        if (touch ? far > TOUCH_SLOP : far > MOUSE_SLOP) touch ? end() : lift();
        return;
      }
      place(ghost.current, at.current);
      const next = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>("[data-drop]")?.dataset.drop ?? null;
      if (next === over) return;
      over = next;
      if (next) haptic();
      setDrag({ item, over: next });
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      const was = lifted.current;
      end();
      if (!was) return;
      // Letting go must not also open the card.
      const block = (c: MouseEvent) => {
        c.preventDefault();
        c.stopPropagation();
      };
      window.addEventListener("click", block, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener("click", block, { capture: true }), 100);
      if (over) onDrop(item, over);
    };
    const cancel = (ev: PointerEvent) => ev.pointerId === id && end();
    const key = (ev: KeyboardEvent) => ev.key === "Escape" && end();
    const end = () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key);
      stop.current = null;
      lifted.current = false;
      touching.current = false;
      setDrag(null);
    };
    stop.current = end;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key);
  };

  return {
    list,
    dragged: drag?.item.id,
    handlers: (item: Item) => ({ onPointerDown: (e: ReactPointerEvent) => start(e, item) }),
    overlay: drag && <Overlay drag={drag} ghost={ghost} at={at} />,
  };
}

/** The card in hand hangs under the pointer, so it doesn't cover the section it is over. */
function place(el: HTMLElement | null, { x, y }: { x: number; y: number }) {
  if (!el) return;
  const half = el.offsetWidth / 2;
  const left = Math.min(Math.max(x, half + 8), window.innerWidth - half - 8);
  el.style.transform = `translate(${left - half}px, ${y + 18}px) rotate(-2deg)`;
}

function Overlay({ drag, ghost, at }: { drag: Drag; ghost: RefObject<HTMLDivElement | null>; at: RefObject<{ x: number; y: number }> }) {
  const shelves = useShelves();
  const own = shelfOf(drag.item, shelves);
  const Icon = shelfIcon(own.icon);
  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-50 cursor-grabbing select-none">
      <div className="pointer-events-auto mx-auto max-w-3xl border-b border-line bg-surface/95 px-4 pb-4 pt-[max(env(safe-area-inset-top),0.75rem)] shadow-xl backdrop-blur-xl md:mt-2 md:rounded-3xl md:border">
        <div className="pb-2 text-xs font-medium text-muted">Перенести в раздел</div>
        <div className="grid max-h-[45dvh] grid-cols-2 gap-2 overflow-hidden sm:grid-cols-4">
          {shelves.map((s) => {
            const ShelfIcon = shelfIcon(s.icon);
            const here = s.id === own.id;
            return (
              <div
                key={s.id}
                data-drop={here ? undefined : s.id}
                className={cn(
                  "flex min-h-13 items-center gap-2 rounded-2xl border border-dashed border-line px-3 text-sm font-semibold transition-colors",
                  here && "border-transparent bg-surface-2/60 font-medium text-muted",
                  drag.over === s.id && "border-solid border-accent bg-accent text-white",
                )}
              >
                <ShelfIcon className="size-4.5 shrink-0" />
                <span className="min-w-0 truncate">{s.title}</span>
              </div>
            );
          })}
        </div>
      </div>
      <div
        ref={(el) => {
          ghost.current = el;
          place(el, at.current);
        }}
        className="absolute left-0 top-0 flex max-w-64 items-center gap-2 rounded-2xl border border-accent bg-surface px-3 py-2.5 text-sm font-semibold text-fg shadow-xl"
      >
        <Icon className="size-4.5 shrink-0 text-accent" />
        <span className="min-w-0 truncate">{drag.item.title}</span>
      </div>
    </div>,
    document.body,
  );
}
