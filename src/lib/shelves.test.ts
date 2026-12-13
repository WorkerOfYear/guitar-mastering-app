import { describe, expect, it } from "vitest";
import { blocksOf } from "./library";
import { addTopic, DEFAULT_SHELVES, defaultTitle, raiseShelf, removeShelf, renameTopic, shelfOf, shelfPatch, shelvesOf, topicOf, updateShelf, wordsOf } from "./shelves";
import type { Item, Shelf } from "@/shared/types";

const item = (p: Partial<Item>): Item => ({ id: "a", type: "technique", title: "A", status: "active", links: [], createdAt: 0, ...p });
const jam: Shelf = { id: "shelf-1", title: "Джемы", icon: "guitar", base: "theory", topics: ["Блюз"] };
const shelves = [...DEFAULT_SHELVES, jam];
const by = (id: string) => shelves.find((s) => s.id === id)!;

describe("sections", () => {
  it("items from before editable sections belong by their type", () => {
    expect(shelfOf(item({ type: "lick" }), shelvesOf({})).title).toBe("Лики");
    expect(shelfOf(item({ type: "theory", shelf: "shelf-1" }), shelves)).toBe(jam);
    // Its section is gone: one that works the same way.
    expect(shelfOf(item({ type: "theory", shelf: "nope" }), shelves).id).toBe("theory");
  });

  it("moving an item keeps its blocks and drops a topic the new section lacks", () => {
    const song = item({ type: "song", video: { youtubeId: "a" }, notes: "n" });
    const moved = { ...song, ...shelfPatch(song, jam, shelves) };
    expect(moved).toMatchObject({ type: "theory", shelf: "shelf-1" });
    expect(blocksOf(moved)).toEqual(blocksOf(song));
    const lesson = item({ type: "theory", category: "Импровизация" });
    expect(topicOf(lesson, shelves)).toBe("Импровизация");
    expect({ ...lesson, ...shelfPatch(lesson, by("technique"), shelves) }.category).toBeUndefined();
    const warm = item({ category: "Разминка" });
    expect({ ...warm, ...shelfPatch(warm, by("lick"), shelves) }.category).toBe("Разминка");
  });

  it("names untitled items, with the singular only for the original names", () => {
    expect(defaultTitle([item({ type: "lick" }), item({ type: "song" })], by("lick"), shelves)).toBe("Лик 2");
    expect(defaultTitle([], jam, shelves)).toBe("Джемы 1");
    expect(wordsOf(by("lick")).fresh).toEqual(["Новый", "лик"]);
    expect(wordsOf({ ...by("lick"), title: "Фразы" }).fresh).toEqual(["Новое в", "«Фразы»"]);
  });

  it("a new base changes the section's items and keeps them in it", () => {
    const lib = updateShelf({ shelves, items: [item({ type: "lick" }), item({ id: "b", type: "song" })] }, "lick", { base: "song" });
    expect(lib.items[0]).toMatchObject({ type: "song", shelf: "lick" });
    expect(shelfOf(lib.items[0], lib.shelves).id).toBe("lick");
    expect(lib.items[1].shelf).toBeUndefined();
  });

  it("deleting a section moves its items", () => {
    const lib = removeShelf({ shelves, items: [item({ type: "theory", shelf: "shelf-1", category: "Блюз" })] }, "shelf-1", "lick");
    expect(lib.shelves).toEqual(DEFAULT_SHELVES);
    expect(lib.items[0]).toMatchObject({ type: "lick", shelf: "lick", category: undefined });
    const one = { shelves: [jam], items: [] };
    expect(removeShelf(one, "shelf-1", "shelf-1")).toBe(one);
  });

  it("renaming and removing a topic is carried to the cards of that section only", () => {
    const items = [item({ type: "theory", category: "Теория" }), item({ id: "b", category: "Теория" })];
    const topics = (lib: { shelves: Shelf[] }, id: string) => lib.shelves.find((s) => s.id === id)!.topics;
    const renamed = renameTopic({ shelves, items }, "theory", "Теория", "Гармония");
    expect(topics(renamed, "theory")).toEqual(["Гармония", "Импровизация", "Техника"]);
    expect(renamed.items.map((i) => i.category)).toEqual(["Гармония", "Теория"]);
    expect(renameTopic(renamed, "theory", "Гармония").items[0].category).toBeUndefined();
    expect(topics(renameTopic({ shelves, items }, "theory", "Теория", "Техника"), "theory")).toEqual(["Техника", "Импровизация"]);
    expect(topics(addTopic({ shelves, items }, "lick", "Блюз"), "lick")).toEqual(["Блюз"]);
  });

  it("moves a section up", () => {
    expect(raiseShelf({ shelves, items: [] }, "lick").shelves.map((s) => s.id)).toEqual(["song", "lick", "technique", "theory", "shelf-1"]);
  });
});
