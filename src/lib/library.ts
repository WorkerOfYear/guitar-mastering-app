import type { BlockId, Item, VideoLink } from "@/shared/types";

/** All of an item's videos, in order. */
export const videosOf = (item: Pick<Item, "video" | "moreVideos">): VideoLink[] => (item.video ? [item.video, ...(item.moreVideos ?? [])] : (item.moreVideos ?? []));

/** The edit that stores this list of videos: the first in `video` (what an older app reads), the rest after it. */
export const videosPatch = (videos: VideoLink[]): Pick<Item, "video" | "moreVideos"> => ({
  video: videos[0],
  moreVideos: videos.length > 1 ? videos.slice(1) : undefined,
});

/** The same video (YouTube start offsets aside). */
export const sameVideo = (a: VideoLink, b: VideoLink) => a.youtubeId === b.youtubeId && a.instagramId === b.instagramId;

export type LibraryTab = "exercises" | "pieces";

/** Songs are "pieces"; everything else is an exercise. */
export const tabOf = (item: Item): LibraryTab => (item.type === "song" ? "pieces" : "exercises");
export const isExercise = (item: Item) => tabOf(item) === "exercises";

/** "Разобрано" is the user's own mark: the item (or every section of a piece) is in rotation. */
export function isMastered(item: Item): boolean {
  return item.sections?.length ? item.sections.every((s) => s.status === "rotation") : item.status === "rotation";
}

/** The edit that marks an item (and all its sections) as learned, or sends it back to work. */
export function masteredPatch(item: Item, on: boolean): Partial<Item> {
  const status = on ? "rotation" : "active";
  return { status, ...(item.sections?.length ? { sections: item.sections.map((s) => ({ ...s, status })) } : {}) };
}

const hasScore = (item: Item) => !!(item.tab || item.tabFile || item.audioFile);
const hasTempo = (item: Item) => item.startBpm != null || item.targetBpm != null;

/**
 * Blocks that come one per thing they hold: a "Видео" block per video. The k-th such block in the list shows
 * the k-th video; a block past the last video is a new one waiting for its link.
 */
export const REPEATABLE: BlockId[] = ["video"];
const heldBy = (item: Item, id: BlockId) => (id === "video" ? videosOf(item).length : 0);

/** Which one of its kind the block at `index` is (0 for the first "Видео", 1 for the second…). */
export const nthOf = (blocks: BlockId[], index: number) => blocks.slice(0, index).filter((b) => b === blocks[index]).length;

/** A block per video: a list from an older app names one block for them all, so the missing ones follow the last. */
function oneEach(item: Item, list: BlockId[]): BlockId[] {
  let out = list;
  for (const id of REPEATABLE) {
    const have = out.filter((b) => b === id).length;
    const need = heldBy(item, id);
    // No block at all: the user took it away (an older app kept the data), so it stays hidden.
    if (!have || have >= need) continue;
    const last = out.lastIndexOf(id) + 1;
    out = [...out.slice(0, last), ...Array<BlockId>(need - have).fill(id), ...out.slice(last)];
  }
  return out;
}

/**
 * An item's blocks: its own list, or (made before blocks existed) whatever its fields hold.
 * The recording belongs to "Табы и ноты": a "Запись" block saved earlier turns into that block.
 */
export function blocksOf(item: Item): BlockId[] {
  if (item.blocks) {
    const merged = item.blocks.map((b) => (b === "audio" ? "score" : b));
    return oneEach(
      item,
      merged.filter((b, i) => REPEATABLE.includes(b) || merged.indexOf(b) === i),
    );
  }
  const list: BlockId[] = [];
  for (let i = 0; i < videosOf(item).length; i++) list.push("video");
  if (hasScore(item)) list.push("score");
  if (item.theory) list.push("board");
  if (hasTempo(item)) list.push("metronome");
  if (item.notes || item.description) list.push("notes");
  return list;
}

export const hasBlock = (item: Item, id: BlockId) => blocksOf(item).includes(id);

/**
 * Takes away the block at `index` of blocksOf(). A video's block takes its video with it (the caller deletes the
 * downloaded file); any other block's content stays in the item, so adding the block back brings it back.
 */
export function removeBlockAtPatch(item: Item, index: number): Partial<Item> {
  const list = blocksOf(item);
  const blocks = list.filter((_, i) => i !== index);
  if (list[index] !== "video") return { blocks };
  const k = nthOf(list, index);
  const videos = videosOf(item);
  return k < videos.length ? { blocks, ...videosPatch(videos.filter((_, j) => j !== k)) } : { blocks };
}

/** Adds a block at the end, with sensible starting values; a repeatable one adds one more of its kind. */
export function addBlockPatch(item: Item, id: BlockId): Partial<Item> {
  const blocks = [...blocksOf(item).filter((b) => b !== id || REPEATABLE.includes(id)), id];
  switch (id) {
    case "metronome":
      return { blocks, startBpm: item.startBpm ?? 60, targetBpm: item.targetBpm ?? 120 };
    case "notes":
      return { blocks, notes: item.notes ?? item.description ?? "" };
    default:
      return { blocks };
  }
}

/**
 * Removes a block (no questions asked). What it held stays in the item and on the device, unused while the
 * block is gone, so adding the block back brings it all back. (Every block of the kind; one video: removeBlockAtPatch.)
 */
export function removeBlockPatch(item: Item, id: BlockId): Partial<Item> {
  return { blocks: blocksOf(item).filter((b) => b !== id) };
}

/** What an item can be played with in a session; the first one is what opens. */
export type Material = "video" | "score" | "board";

export const MATERIAL_LABEL: Record<Material, string> = { video: "Видео", score: "Табы", board: "Гриф" };

/**
 * Materials in the order they open. An exercise follows its blocks. A piece opens on a tab with its
 * recording first (the notes follow the sound), then the video, then the tab or recording alone.
 */
export function materialsOf(item: Item): Material[] {
  if (isExercise(item))
    return blocksOf(item).filter(
      (b): b is Material => (b === "video" && videosOf(item).length > 0) || (b === "score" && hasScore(item)) || (b === "board" && !!item.theory),
    );
  const b = blocksOf(item);
  const tab = b.includes("score") && !!(item.tab || item.tabFile);
  const recording = b.includes("score") && !!item.audioFile;
  const list: Material[] = [];
  if (tab && item.audioFile) list.push("score");
  if (b.includes("video") && videosOf(item).length) list.push("video");
  if ((tab || recording) && !list.includes("score")) list.push("score");
  if (b.includes("board") && item.theory) list.push("board");
  return list;
}

/** Plays along with the metronome: an exercise only when it has the block, a piece when nothing else plays. */
export const withMetronome = (item: Item) => (isExercise(item) ? hasBlock(item, "metronome") : true);

/**
 * The description and notes shown in a session. An exercise shows its "Заметки" block (which took over the
 * old description) only while it has that block; a piece shows both fields as they are.
 */
export function shownText(item: Item): { description?: string; notes?: string } {
  if (!isExercise(item)) return { description: item.description, notes: item.notes };
  return hasBlock(item, "notes") ? { notes: item.notes || item.description } : {};
}

/** A name for an exercise left untitled: "Упражнение 7". */
export const defaultExerciseTitle = (items: Item[]) => `Упражнение ${items.filter(isExercise).length + 1}`;
