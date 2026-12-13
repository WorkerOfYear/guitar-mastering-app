import { describe, expect, it } from "vitest";
import { buildPlan } from "./plan";
import { STARTER_LIBRARY } from "@/data/library";
import { DEFAULT_PRACTICE } from "@/store/data";
import { weekStreak, sessionStreak, recordsSince } from "@/lib/stats";
import { cleanBpm } from "@/lib/progress";
import type { Item, SessionLog, TempoEntry } from "@/shared/types";

const base = { items: STARTER_LIBRARY, lastPlayed: {}, recentKeys: [], practice: DEFAULT_PRACTICE };

describe("buildPlan", () => {
  it("warms up with one exercise, not a song, when nothing is marked as a warm-up", () => {
    const make = (id: string, type: string) => ({ id, title: id, type, status: "active", links: [] }) as unknown as Item;
    const items = [make("song1", "song"), make("ex1", "technique"), make("ex2", "technique"), make("song2", "song")];
    const ids = (p: ReturnType<typeof buildPlan>) => p.map((b) => b.entries.map((e) => e.itemId));
    const [warmup, fresh, review] = ids(buildPlan({ ...base, items, lastPlayed: { ex1: "2026-12-01" } }, () => 0));
    expect(warmup).toEqual(["ex2"]);
    expect([...fresh, ...review]).not.toContain("ex2");
    // Songs only: no warm-up to offer. One exercise only: it is still studied too.
    expect(ids(buildPlan({ ...base, items: [make("song1", "song")] }, () => 0))[0]).toEqual([]);
    expect(ids(buildPlan({ ...base, items: [make("ex1", "technique")] }, () => 0)).slice(0, 2)).toEqual([["ex1"], ["ex1"]]);
  });

  it("warms up with a card whose topic is «Разминка»", () => {
    const make = (id: string, category?: string) => ({ id, title: id, type: "technique", status: "active", links: [], category }) as unknown as Item;
    const plan = buildPlan({ ...base, items: [make("a"), make("w", "Разминка"), make("b")] }, () => 0);
    expect(plan[0].entries).toEqual([{ itemId: "w" }]);
    expect(plan.slice(1).flatMap((b) => b.entries).some((e) => e.itemId === "w")).toBe(false);
  });

  it("repeats licks and leaves lessons to the user", () => {
    const make = (id: string, type: string) => ({ id, title: id, type, status: "active", links: [] }) as unknown as Item;
    const items = [make("ex", "technique"), make("song", "song"), make("lick", "lick"), make("lesson", "theory")];
    const ids = (list: Item[]) => buildPlan({ ...base, items: list }, () => 0).map((b) => b.entries.map((e) => e.itemId)).slice(0, 3);
    expect(ids(items)).toEqual([["ex"], ["song"], ["lick"]]);
    expect(ids([make("lick", "lick")])).toEqual([[], ["lick"], []]);
  });

  it("picks the longest-unplayed by default and a random set when shuffled", () => {
    const items = Array.from({ length: 8 }, (_, i) => ({ id: `t${i}`, title: `T${i}`, type: "technique", status: "active", links: [], sections: [] }) as unknown as Item);
    const input = { ...base, items };
    const flat = (p: ReturnType<typeof buildPlan>) => p.flatMap((b) => b.entries.map((e) => e.itemId)).join();
    const plain = buildPlan(input, () => 0.5);
    expect(flat(buildPlan(input, () => 0.5))).toBe(flat(plain));
    let n = 1;
    const rnd = () => ((n = (n * 48271) % 2147483647) / 2147483647);
    const sets = new Set(Array.from({ length: 8 }, () => flat(buildPlan({ ...input, shuffle: true }, rnd))));
    expect(sets.size).toBeGreaterThan(1);
    expect(buildPlan({ ...input, shuffle: true }, rnd).map((b) => b.minutes)).toEqual(plain.map((b) => b.minutes));
  });
  it("follows the hand-made plan and skips entries that no longer exist", () => {
    const items = STARTER_LIBRARY.map((i) => (i.id === "tech-vibrato" ? { ...i, status: "archived" as const } : i));
    const template = {
      warmup: [{ itemId: "wu-spider" }, { itemId: "gone" }],
      new: [
        { itemId: "song-ascend", sectionId: "part2" },
        { itemId: "song-ascend", sectionId: "nope" },
      ],
      review: [{ itemId: "tech-vibrato" }, { itemId: "th-modes" }],
    };
    const plan = buildPlan({ ...base, items, template }, () => 0);
    expect(plan[0].entries).toEqual([{ itemId: "wu-spider" }]);
    expect(plan[0].minutes).toBe(DEFAULT_PRACTICE.blocks.warmup);
    expect(plan[1].entries).toEqual([{ itemId: "song-ascend", sectionId: "part2" }]);
    expect(plan[2].entries).toEqual([{ itemId: "th-modes" }]);
    expect(plan[3].improv?.key).toBeTruthy();
  });
  it("times every block as set for it, not by its exercises' own minutes", () => {
    // "15min workout" says 3 minutes, the warm-up block is set to 15: the session counts 15.
    const items = STARTER_LIBRARY.map((i) => (i.id === "wu-video" ? { ...i, title: "15min workout", minutes: 3 } : i));
    const practice = { ...DEFAULT_PRACTICE, blocks: { warmup: 15, new: 25, review: 10, improv: 5 } };
    const minutes = (p: ReturnType<typeof buildPlan>) => p.map((b) => b.minutes);
    expect(minutes(buildPlan({ ...base, items, practice }))).toEqual([15, 25, 10, 5]);
    const template = { warmup: [{ itemId: "wu-video" }, { itemId: "wu-spider" }], new: [{ itemId: "tech-3nps" }], review: [] };
    expect(minutes(buildPlan({ ...base, items, practice, template }))).toEqual([15, 25, 10, 5]);
  });
  it("plans automatically while the hand-made plan is empty", () => {
    const empty = { warmup: [], new: [], review: [] };
    expect(buildPlan({ ...base, template: empty }, () => 0)).toEqual(buildPlan(base, () => 0));
  });
  it("builds four blocks from the starter library", () => {
    const plan = buildPlan(base, () => 0);
    expect(plan.map((b) => b.kind)).toEqual(["warmup", "new", "review", "improv"]);
    expect(plan[0].entries).toEqual([{ itemId: "wu-video" }]);
    expect(plan[0].minutes).toBe(15);
    expect(plan[1].entries).toEqual([{ itemId: "song-tech-diff", sectionId: "intro" }, { itemId: "tech-3nps" }]);
    // Lessons (the "theory" of the starter library) are not planned by themselves.
    expect(plan[2].entries.map((e) => e.itemId)).toEqual(["tech-gilbert-skip"]);
    expect(plan[3].improv?.key).toBeTruthy();
  });
  it("never plans warm-up material into the other blocks", () => {
    const items = STARTER_LIBRARY.map((i) => (i.id === "wu-video" ? { ...i, warmup: false } : i.id === "wu-spider" ? { ...i, warmup: true } : i));
    const plan = buildPlan({ ...base, items });
    expect(plan[0].entries).toEqual([{ itemId: "wu-spider" }]);
    expect(plan.flatMap((b) => b.entries).some((e) => e.itemId === "wu-video")).toBe(false);
  });
  it("takes the least recently played active units first", () => {
    const lastPlayed = { "tech-3nps": "2026-10-09", "tech-gilbert-skip": "2026-10-01", "song-tech-diff#intro": "2026-10-05" };
    const plan = buildPlan({ ...base, lastPlayed });
    expect(plan[1].entries).toEqual([{ itemId: "tech-gilbert-skip" }, { itemId: "song-tech-diff", sectionId: "intro" }]);
  });
  it("puts pinned rotation units first and falls back to active units", () => {
    const items: Item[] = STARTER_LIBRARY.map((i) =>
      i.id === "song-tech-diff" ? { ...i, sections: i.sections!.map((s, n) => ({ ...s, status: n === 0 ? "rotation" : n === 1 ? "active" : "queue" })) } : i,
    );
    const lastPlayed = { "song-tech-diff#intro": "2026-10-09", "tech-3nps": "2026-10-09" };
    const plan = buildPlan({ ...base, items, lastPlayed });
    expect(plan[2].entries[0]).toEqual({ itemId: "song-tech-diff", sectionId: "intro" });
    expect(plan[1].entries).toContainEqual({ itemId: "song-tech-diff", sectionId: "riff" });

    const noRotation = STARTER_LIBRARY.map((i) => (i.status === "rotation" ? { ...i, status: "queue" as const } : i));
    const p2 = buildPlan({ ...base, items: noRotation, practice: { ...DEFAULT_PRACTICE, maxNew: 1 } });
    expect(p2[2].entries.length).toBeGreaterThan(0);
    expect(p2[2].entries).not.toContainEqual(p2[1].entries[0]);
  });
});

const session = (date: string, minutes = 60): SessionLog => ({
  id: date,
  date,
  startedAt: 0,
  endedAt: 0,
  blocks: [{ kind: "new", plannedSec: 0, actualSec: minutes * 60, entries: [] }],
});

describe("stats", () => {
  const practice = { days: [1, 3, 6] }; // Mon, Wed, Sat
  it("counts complete weeks", () => {
    // 2026-10-05 is a Monday
    const sessions = ["2026-09-28", "2026-09-30", "2026-10-03", "2026-10-05", "2026-10-07", "2026-10-10"].map((d) => session(d));
    expect(weekStreak(sessions, practice, "2026-10-10")).toBe(2);
    expect(weekStreak(sessions.slice(0, 5), practice, "2026-10-08")).toBe(1); // this week still on track
    expect(weekStreak(sessions.slice(0, 4), practice, "2026-10-10")).toBe(0); // only Monday this week, no practice days left
  });
  it("counts the session streak on practice days", () => {
    const sessions = ["2026-10-03", "2026-10-05", "2026-10-07"].map((d) => session(d));
    expect(sessionStreak(sessions, practice, "2026-10-08")).toBe(3);
    expect(sessionStreak(sessions, practice, "2026-10-11")).toBe(0); // Saturday 10th missed
  });
  it("finds tempo records and the clean tempo", () => {
    const t = (date: string, bpm: number, result: TempoEntry["result"] = "clean"): TempoEntry => ({ itemId: "x", date, at: Date.parse(date), bpm, result });
    const log = [t("2026-09-01", 100), t("2026-10-01", 110), t("2026-10-08", 120, "errors"), t("2026-10-09", 115)];
    expect(recordsSince(log, "2026-10-05").map((r) => r.bpm)).toEqual([115]);
    expect(cleanBpm(log, { itemId: "x" }, "2026-10-10")).toBe(115);
    expect(cleanBpm(log.slice(0, 1), { itemId: "x" }, "2026-10-10")).toBe(100);
  });
});
