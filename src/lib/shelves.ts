import type { Item, ItemType, Shelf } from "@/shared/types";
import { blocksOf } from "./library";

// The library's sections. The user edits them in the settings; each has a "base", one of the four item types,
// which decides how its items are built and planned. An item's `type` always equals its section's base.

/** What the app starts with. The ids equal the bases: items made before sections could be edited belong to them by type. */
export const DEFAULT_SHELVES: Shelf[] = [
  { id: "song", title: "Произведения", icon: "note", base: "song" },
  { id: "technique", title: "Упражнения", icon: "dumbbell", base: "technique" },
  { id: "lick", title: "Лики", icon: "curve", base: "lick" },
  { id: "theory", title: "Уроки", icon: "cap", base: "theory", topics: ["Теория", "Импровизация", "Техника"] },
];

/** How a section's items are practised, in the user's words. */
export const BASES: { base: ItemType; title: string; hint: string }[] = [
  { base: "song", title: "Учу целиком", hint: "Есть отметка «Разобрано». Случайный план берёт в «Разбор нового», а разобранное — в «Повторение»." },
  { base: "technique", title: "Тренирую", hint: "Случайный план берёт в «Разминку» и «Разбор нового»." },
  { base: "lick", title: "Повторяю", hint: "Случайный план берёт в «Повторение»." },
  { base: "theory", title: "Смотрю", hint: "В случайный план не попадает, только в твои планы." },
];

export const shelvesOf = (s: { shelves?: Shelf[] }): Shelf[] => (s.shelves?.length ? s.shelves : DEFAULT_SHELVES);

/** The item's section. If it is gone (deleted on another device), the first one that works the same way. */
export function shelfOf(item: Pick<Item, "type" | "shelf">, shelves: Shelf[]): Shelf {
  const id = item.shelf ?? item.type;
  return shelves.find((s) => s.id === id) ?? shelves.find((s) => s.base === item.type) ?? shelves[0];
}

/** The item's topic, if its section has such a one. */
export function topicOf(item: Item, shelves: Shelf[]): string | undefined {
  return item.category && shelfOf(item, shelves).topics?.includes(item.category) ? item.category : undefined;
}

const WORDS: Record<string, { many: string; one: string; lead: string }> = {
  song: { many: "Произведения", one: "Произведение", lead: "Новое" },
  technique: { many: "Упражнения", one: "Упражнение", lead: "Новое" },
  lick: { many: "Лики", one: "Лик", lead: "Новый" },
  theory: { many: "Уроки", one: "Урок", lead: "Новый" },
};

/** What one item is called; `fresh` is the new one's heading, its second word the section's. Only known for the original names; a name of the user's own can't be put in the singular. */
export function wordsOf(shelf: Shelf): { one: string; fresh: [string, string]; remove: string } {
  const w = WORDS[shelf.id];
  return w && w.many === shelf.title
    ? { one: w.one, fresh: [w.lead, w.one.toLowerCase()], remove: w.one.toLowerCase() }
    : { one: shelf.title, fresh: ["Новое в", `«${shelf.title}»`], remove: "карточку" };
}

/** A name for an item left untitled: "Упражнение 7", "Лик 2". */
export const defaultTitle = (items: Item[], shelf: Shelf, shelves: Shelf[]) =>
  `${wordsOf(shelf).one} ${items.filter((i) => shelfOf(i, shelves).id === shelf.id).length + 1}`;

/** The edit that puts an item into another section. Its blocks are written down, so nothing on the card changes. */
export function shelfPatch(item: Item, to: Shelf, shelves: Shelf[]): Partial<Item> {
  const topic = topicOf(item, shelves);
  return { shelf: to.id, type: to.base, blocks: blocksOf(item), ...(topic && !to.topics?.includes(topic) ? { category: undefined } : {}) };
}

// --- edits made in the settings

export interface Library {
  shelves: Shelf[];
  items: Item[];
}

const mapShelf = (lib: Library, id: string, fn: (s: Shelf) => Shelf) => lib.shelves.map((s) => (s.id === id ? fn(s) : s));
const inShelf = (lib: Library, id: string) => (i: Item) => shelfOf(i, lib.shelves).id === id;

export const addShelf = (lib: Library, shelf: Shelf): Library => ({ ...lib, shelves: [...lib.shelves, shelf] });

/** Changing the base changes every item of the section with it. */
export function updateShelf(lib: Library, id: string, patch: Partial<Pick<Shelf, "title" | "icon" | "base">>): Library {
  const shelves = mapShelf(lib, id, (s) => ({ ...s, ...patch }));
  const was = lib.shelves.find((s) => s.id === id);
  if (!was || !patch.base || patch.base === was.base) return { ...lib, shelves };
  const now = shelves.find((s) => s.id === id)!;
  const mine = inShelf(lib, id);
  return { shelves, items: lib.items.map((i) => (mine(i) ? { ...i, ...shelfPatch(i, now, lib.shelves) } : i)) };
}

export function raiseShelf(lib: Library, id: string): Library {
  const at = lib.shelves.findIndex((s) => s.id === id);
  if (at < 1) return lib;
  const shelves = [...lib.shelves];
  [shelves[at - 1], shelves[at]] = [shelves[at], shelves[at - 1]];
  return { ...lib, shelves };
}

/** Its items go to another section; the last section stays. */
export function removeShelf(lib: Library, id: string, toId: string): Library {
  const to = lib.shelves.find((s) => s.id === toId);
  if (!to || toId === id) return lib;
  const mine = inShelf(lib, id);
  return {
    shelves: lib.shelves.filter((s) => s.id !== id),
    items: lib.items.map((i) => (mine(i) ? { ...i, ...shelfPatch(i, to, lib.shelves) } : i)),
  };
}

export const addTopic = (lib: Library, id: string, topic: string): Library => ({
  ...lib,
  shelves: mapShelf(lib, id, (s) => ({ ...s, topics: [...new Set([...(s.topics ?? []), topic])] })),
});

/** Renames a topic (into an existing one: joins them) or, with no new name, removes it. The cards follow. */
export function renameTopic(lib: Library, id: string, from: string, to?: string): Library {
  const mine = inShelf(lib, id);
  return {
    shelves: mapShelf(lib, id, (s) => ({ ...s, topics: [...new Set((s.topics ?? []).flatMap((t) => (t !== from ? [t] : to ? [to] : [])))] })),
    items: lib.items.map((i) => (i.category === from && mine(i) ? { ...i, category: to } : i)),
  };
}
