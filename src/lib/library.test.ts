import { describe, expect, it } from "vitest";
import { addBlockPatch, blocksOf, isMastered, masteredPatch, materialsOf, nthOf, removeBlockAtPatch, removeBlockPatch, sameVideo, scoresOf, withScorePatch, defaultTitle, isExercise, kindPatch, topicOf, videosOf, videosPatch } from "./library";
import type { Item } from "@/shared/types";

const item = (p: Partial<Item>): Item => ({ id: "a", type: "technique", title: "A", status: "active", links: [], createdAt: 0, ...p });

describe("library", () => {
  it("splits songs from exercises", () => {
    expect(isExercise(item({ type: "song" }))).toBe(false);
    for (const type of ["technique", "lick", "theory"] as const) expect(isExercise(item({ type }))).toBe(true);
  });

  it("a piece is mastered only when every section is", () => {
    const sec = (id: string, status: "active" | "rotation") => ({ id, title: id, status });
    expect(isMastered(item({ type: "song", sections: [sec("a", "rotation"), sec("b", "active")] }))).toBe(false);
    expect(isMastered(item({ type: "song", sections: [sec("a", "rotation"), sec("b", "rotation")] }))).toBe(true);
    expect(isMastered(item({ status: "rotation" }))).toBe(true);
  });

  it("marking a piece covers its sections", () => {
    const song = item({ type: "song", sections: [{ id: "a", title: "a", status: "queue" }] });
    const done = { ...song, ...masteredPatch(song, true) };
    expect(isMastered(done)).toBe(true);
    expect(isMastered({ ...done, ...masteredPatch(done, false) })).toBe(false);
  });

  it("an old exercise gets its blocks from its fields", () => {
    expect(blocksOf(item({}))).toEqual([]);
    const old = item({ video: { youtubeId: "x" }, tab: "...", theory: { tab: "scale", tonic: "A" }, targetBpm: 120, description: "d" });
    expect(blocksOf(old)).toEqual(["video", "score", "board", "metronome", "notes"]);
  });

  it("adds and removes blocks", () => {
    let ex = item({});
    ex = { ...ex, ...addBlockPatch(ex, "board") };
    ex = { ...ex, ...addBlockPatch(ex, "metronome") };
    expect(ex.blocks).toEqual(["board", "metronome"]);
    expect(ex.targetBpm).toBe(120);
    ex = { ...ex, ...removeBlockPatch(ex, "metronome"), targetBpm: 140 };
    expect(ex.blocks).toEqual(["board"]);
    // What the block held stays: adding it back brings the tempo back.
    expect({ ...ex, ...addBlockPatch(ex, "metronome") }.targetBpm).toBe(140);
    // An empty block list stays empty instead of falling back to the fields.
    ex = { ...ex, ...removeBlockPatch(ex, "board"), video: { youtubeId: "x" } };
    expect(blocksOf(ex)).toEqual([]);
  });

  it("an exercise opens its materials in block order", () => {
    const theory = { tab: "chord" as const, tonic: "C" };
    expect(materialsOf(item({ theory, video: { youtubeId: "x" }, blocks: ["board", "metronome", "video"] }))).toEqual(["board", "video"]);
    // A block with nothing in it yet isn't something to play.
    expect(materialsOf(item({ blocks: ["video", "score"] }))).toEqual([]);
  });

  it("a piece keeps its recording inside its tabs block", () => {
    const song = item({ type: "song", video: { youtubeId: "x" }, tabFile: { name: "a.gp", size: 1 }, audioFile: { name: "a.mp3", size: 1 } });
    expect(blocksOf(song)).toEqual(["video", "score"]);
    // A "Запись" block saved earlier is now part of "Табы и ноты".
    expect(blocksOf({ ...song, blocks: ["video", "audio", "notes"] })).toEqual(["video", "score", "notes"]);
    expect(blocksOf({ ...song, blocks: ["audio", "score"] })).toEqual(["score"]);
    // A removed block's material isn't played.
    expect(materialsOf({ ...song, blocks: ["score"] })).toEqual(["score"]);
    expect(materialsOf({ ...song, blocks: ["video"] })).toEqual(["video"]);
  });

  it("a piece opens a tab with its recording first", () => {
    const synced = { tabFile: { name: "a.gp", size: 1 }, audioFile: { name: "a.mp3", size: 1 } };
    expect(materialsOf(item({ type: "song", video: { youtubeId: "x" }, ...synced }))).toEqual(["score", "video"]);
    expect(materialsOf(item({ type: "song", video: { youtubeId: "x" }, tab: "..." }))).toEqual(["video", "score"]);
  });
});

describe("several videos", () => {
  const a = { youtubeId: "aaaaaaaaaaa" };
  const b = { instagramId: "Bcode" };
  const c = { youtubeId: "ccccccccccc", start: 30 };

  it("keeps the first in `video` (what an older app reads) and the rest after it", () => {
    expect(videosPatch([a, b, c])).toEqual({ video: a, moreVideos: [b, c] });
    expect(videosPatch([a])).toEqual({ video: a, moreVideos: undefined });
    expect(videosPatch([])).toEqual({ video: undefined, moreVideos: undefined });
  });

  it("reads them back in order", () => {
    expect(videosOf(item(videosPatch([a, b, c])))).toEqual([a, b, c]);
    expect(videosOf(item({ video: a }))).toEqual([a]);
    expect(videosOf(item({}))).toEqual([]);
  });

  it("a card with videos has the video block and plays them", () => {
    const it2 = item({ ...videosPatch([a, b]) });
    expect(blocksOf(it2)).toContain("video");
    expect(materialsOf(it2)).toContain("video");
  });

  it("the same video with another start is still the same video", () => {
    expect(sameVideo({ youtubeId: "ccccccccccc" }, c)).toBe(true);
    expect(sameVideo(a, b)).toBe(false);
  });

  it("gives each video its own block", () => {
    expect(blocksOf(item({ ...videosPatch([a, b]), blocks: ["video", "notes"] }))).toEqual(["video", "video", "notes"]);
    expect(blocksOf(item({ ...videosPatch([a, b, c]) })).filter((x) => x === "video")).toHaveLength(3);
    expect(nthOf(["video", "notes", "video"], 2)).toBe(1);
  });

  it("adds another video block, and removing one drops its video", () => {
    const two = item({ ...videosPatch([a, b]), blocks: ["video", "video", "notes"] });
    expect(addBlockPatch(two, "video").blocks).toEqual(["video", "video", "notes", "video"]);
    expect(addBlockPatch(two, "notes").blocks).toEqual(["video", "video", "notes"]);
    const p = removeBlockAtPatch(two, 0);
    expect(p.blocks).toEqual(["video", "notes"]);
    expect(videosOf(item({ ...p }))).toEqual([b]);
    // An empty video block (still waiting for its link) goes alone.
    const waiting = item({ video: a, blocks: ["video", "video"] });
    expect(removeBlockAtPatch(waiting, 1)).toEqual({ blocks: ["video"] });
  });
});

describe("several notes", () => {
  const tabA = { name: "a.gp", size: 1 };
  const tabB = { name: "b.gp", size: 2 };
  const two = () => item({ id: "song-x", tabFile: tabA, sections: [{ id: "s1", title: "Intro", status: "active" }], blocks: ["score"], moreScores: [{ id: "n1", tabFile: tabB }] });

  it("sees each set as an item of its own, without the sections", () => {
    const [first, second] = scoresOf(two());
    expect(first.tabFile).toEqual(tabA);
    expect(second).toMatchObject({ id: "song-x:n1", tabFile: tabB, sections: [] });
    expect(second.audioFile).toBeUndefined();
  });

  it("an edit through a set's id changes only that set's notes", () => {
    const after = withScorePatch(two(), "n1", { audioFile: { name: "r.mp3", size: 3 }, sections: [], type: "song" });
    expect(after.moreScores).toEqual([{ id: "n1", tabFile: tabB, audioFile: { name: "r.mp3", size: 3 } }]);
    expect(after.sections).toHaveLength(1);
  });

  it("gives each set its own block; «Ещё ноты» adds an empty set", () => {
    expect(blocksOf(two())).toEqual(["score", "score"]);
    const p = addBlockPatch(two(), "score", () => "n2");
    expect(p.blocks).toEqual(["score", "score", "score"]);
    expect(p.moreScores).toEqual([{ id: "n1", tabFile: tabB }, { id: "n2" }]);
    expect(addBlockPatch(item({}), "score")).toEqual({ blocks: ["score"] });
  });

  it("removing further notes drops them; removing the first moves the next up", () => {
    expect(removeBlockAtPatch(two(), 1)).toEqual({ blocks: ["score"], moreScores: undefined });
    const p = removeBlockAtPatch(two(), 0);
    expect(p).toMatchObject({ blocks: ["score"], tabFile: tabB, moreScores: undefined });
    expect("audioFile" in p && p.audioFile).toBeFalsy();
  });

  it("plays when any set has notes", () => {
    const it2 = item({ type: "song", blocks: ["score", "score"], moreScores: [{ id: "n1", tabFile: tabB, audioFile: { name: "r", size: 1 } }] });
    expect(materialsOf(it2)).toContain("score");
    // An exercise lists each kind once, however many blocks of it there are.
    expect(materialsOf({ ...it2, type: "technique", video: { youtubeId: "aaaaaaaaaaa" }, moreVideos: [{ youtubeId: "bbbbbbbbbbb" }], blocks: ["video", "video", "score", "score"] })).toEqual(["video", "score"]);
  });
});

describe("kinds", () => {
  it("changing the kind keeps the card's blocks", () => {
    const song = item({ type: "song", video: { youtubeId: "a" }, notes: "n" });
    const lick = { ...song, ...kindPatch(song, "lick") };
    expect(lick.type).toBe("lick");
    expect(blocksOf(lick)).toEqual(blocksOf(song));
  });

  it("a lesson's topic goes away with the lesson, any other category stays", () => {
    const lesson = item({ type: "theory", category: "Импровизация" });
    expect(topicOf(lesson)).toBe("Импровизация");
    expect({ ...lesson, ...kindPatch(lesson, "technique") }.category).toBeUndefined();
    const warm = item({ type: "technique", category: "Разминка" });
    expect({ ...warm, ...kindPatch(warm, "lick") }.category).toBe("Разминка");
  });

  it("numbers untitled items within their kind", () => {
    expect(defaultTitle([item({ type: "lick" }), item({ type: "song" })], "lick")).toBe("Лик 2");
    expect(defaultTitle([], "theory")).toBe("Урок 1");
  });
});
