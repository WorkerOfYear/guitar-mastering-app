import { Chip } from "@/components/ui";
import { KINDS } from "@/lib/library";
import type { Item, ItemType } from "@/shared/types";

export type Kind = ItemType | "all";

/** "Все" and the kinds that have something in them. With a single kind there is nothing to choose, so no chips. */
export function KindFilter({ items, value, onChange }: { items: Item[]; value: Kind; onChange: (v: Kind) => void }) {
  const kinds = KINDS.filter((k) => k.type === value || items.some((i) => i.type === k.type));
  if (kinds.length < 2) return null;
  return (
    // Small enough for all five to fit a phone; on a narrower one the row scrolls.
    <div className="no-scrollbar -mx-4 flex gap-0.75 overflow-x-auto px-4 py-0.5 sm:gap-2">
      <Chip active={value === "all"} onClick={() => onChange("all")} className="px-2 text-[11.5px] sm:px-3.5 sm:text-sm">
        Все
      </Chip>
      {kinds.map((k) => (
        <Chip key={k.type} active={value === k.type} onClick={() => onChange(k.type)} className="px-2 text-[11.5px] sm:px-3.5 sm:text-sm">
          {k.many}
        </Chip>
      ))}
    </div>
  );
}
