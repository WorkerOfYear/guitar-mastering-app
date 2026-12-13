import { useEffect, useRef } from "react";
import { Chip } from "@/components/ui";
import { shelfOf } from "@/lib/shelves";
import { useData, useShelves } from "@/store/data";
import type { Item } from "@/shared/types";

/** A section's id, or "all". */
export type Kind = string;

/**
 * "Все" and the library's sections. Empty ones are left out, except in the library itself once the user has
 * set the sections up: a section just made should be seen there.
 */
export function KindFilter({ items, value, onChange, library }: { items: Item[]; value: Kind; onChange: (v: Kind) => void; library?: boolean }) {
  const shelves = useShelves();
  const edited = useData((s) => !!s.shelves?.length);
  const row = useRef<HTMLDivElement>(null);
  const used = new Set(items.map((i) => shelfOf(i, shelves).id));
  const kinds = shelves.filter((s) => s.id === value || used.has(s.id) || (library && edited));
  // With many sections the chosen one may be off the edge, e.g. after coming back from a card.
  useEffect(() => {
    const on = row.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!row.current || !on) return;
    const box = row.current.getBoundingClientRect();
    const r = on.getBoundingClientRect();
    if (r.right > box.right - 16) row.current.scrollLeft += r.right - box.right + 48;
    else if (r.left < box.left + 16) row.current.scrollLeft -= box.left - r.left + 48;
  }, [value]);
  if (kinds.length < 2) return null;
  return (
    // Small enough for the original sections to fit a phone; more of them scroll.
    <div ref={row} className="no-scrollbar -mx-4 flex gap-0.75 overflow-x-auto px-4 py-0.5 sm:gap-2">
      <Chip active={value === "all"} onClick={() => onChange("all")} className="px-2 text-[11.5px] sm:px-3.5 sm:text-sm">
        Все
      </Chip>
      {kinds.map((k) => (
        <Chip key={k.id} active={value === k.id} onClick={() => onChange(k.id)} className="px-2 text-[11.5px] sm:px-3.5 sm:text-sm">
          {k.title}
        </Chip>
      ))}
    </div>
  );
}
