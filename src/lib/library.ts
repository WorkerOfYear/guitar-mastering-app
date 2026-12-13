import type { BlockId, Item, ScoreSet, VideoLink, ItemType } from "@/shared/types";

/** All of an item's videos, in order. */
export const videosOf = (item: Pick<Item, "video" | "moreVideos">): VideoLink[] => (item.video ? [item.video, ...(item.moreVideos ?? [])] : (item.moreVideos ?? []));

/** The edit that stores this list of videos: the first in `video` (what an older app reads), the rest after it. */
export const videosPatch = (videos: VideoLink[]): Pick<Item, "video" | "moreVideos"> => ({
  video: videos[0],
  moreVideos: videos.length > 1 ? videos.slice(1) : undefined,
});

/** The same video (YouTube start offsets aside). */
export const sameVideo = (a: VideoLink, b: VideoLink) => a.youtubeId === b.youtubeId && a.instagramId === b.instagramId;

/** The fields of one set of notes: the tabs or notes file and the recording bound to it. */
export const SCORE_KEYS = ["tab", "tabFile", "audioFile", "audioSync", "audioUnrepeat", "audioSkip", "audioWarnings"] as const;

/** Ids of the notes after the first: `<item id>:<set id>` (item ids have no colon). */
export const scoreViewId = (itemId: string, setId: string) => `${itemId}:${setId}`;
export const splitScoreId = (id: string): [string, string | undefined] => {
  const at = id.indexOf(":");
  return at < 0 ? [id, undefined] : [id.slice(0, at), id.slice(at + 1)];
};

/**
 * An item's notes, each seen as an item: the first is the item itself, each further set a copy with that set's
 * fields, the id `<item id>:<set id>` (where its files are kept) and no sections (those belong to the first notes).
 * Edits through useData().updateItem with that id land in the set.
 */
export function scoresOf(item: Item): Item[] {
  const rest = { ...item };
  for (const k of SCORE_KEYS) delete rest[k];
  return [item, ...(item.moreScores ?? []).map((s) => ({ ...rest, ...s, id: scoreViewId(item.id, s.id), sections: [], moreScores: undefined }))];
}

/** The item with an edit made through a notes set's id: only the notes' own fields go into that set. */
export function withScorePatch(item: Item, setId: string, patch: Partial<Item>): Item {
  const own: Partial<ScoreSet> = {};
  for (const k of SCORE_KEYS) if (k in patch) (own as Record<string, unknown>)[k] = patch[k];
  return { ...item, moreScores: (item.moreScores ?? []).map((s) => (s.id === setId ? { ...s, ...own } : s)) };
}

/**
 * The library's kinds, by what one does with an item: a piece is learned to the end, an exercise is repeated,
 * a lick goes into one's improvisation, a lesson (stored as "theory") is watched and come back to.
 */
export const KINDS: { type: ItemType; title: string; many: string; fresh: string }[] = [
  { type: "song", title: "Произведение", many: "Произведения", fresh: "Новое произведение" },
  { type: "technique", title: "Упражнение", many: "Упражнения", fresh: "Новое упражнение" },
  { type: "lick", title: "Лик", many: "Лики", fresh: "Новый лик" },
  { type: "theory", title: "Урок", many: "Уроки", fresh: "Новый урок" },
];
export const kindOf = (type: ItemType) => KINDS.find((k) => k.type === type) ?? KINDS[1];

/** What a lesson is about, kept in its `category`. */
export const TOPICS = ["Теория", "Импровизация", "Техника"];
export const topicOf = (item: Item) => (item.type === "theory" && item.category && TOPICS.includes(item.category) ? item.category : undefined);

/** Only pieces differ in how they are built and played; licks and lessons work like exercises. */
export const isExercise = (item: Pick<Item, "type">) => item.type !== "song";

/** The edit that turns an item into another kind. Its blocks are written down, so nothing on the card changes. */
export function kindPatch(item: Item, type: ItemType): Partial<Item> {
  return { type, blocks: blocksOf(item), ...(topicOf(item) && type !== "theory" ? { category: undefined } : {}) };
}

/** "Разобрано" is the user's own mark: the item (or every section of a piece) is in rotation. */
export function isMastered(item: Item): boolean {
  return item.sections?.length ? item.sections.every((s) => s.status === "rotation") : item.status === "rotation";
}

/** The edit that marks an item (and all its sections) as learned, or sends it back to work. */
export function masteredPatch(item: Item, on: boolean): Partial<Item> {
  const status = on ? "rotation" : "active";
  return { status, ...(item.sections?.length ? { sections: item.sections.map((s) => ({ ...s, status })) } : {}) };
}

export const hasScore = (item: Pick<Item, "tab" | "tabFile" | "audioFile">) => !!(item.tab || item.tabFile || item.audioFile);
const hasTempo = (item: Item) => item.startBpm != null || item.targetBpm != null;

/**
 * Blocks that come one per thing they hold: a "Видео" block per video, a "Табы и ноты" block per set of notes.
 * The k-th such block in the list shows the k-th video (notes); a video block past the last video is a new one
 * waiting for its link.
 */
export const REPEATABLE: BlockId[] = ["video", "score"];
const heldBy = (item: Item, id: BlockId) =>
  id === "video" ? videosOf(item).length : id === "score" && item.moreScores?.length ? 1 + item.moreScores.length : 0;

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
      // An old "Запись" block next to "Табы и ноты" is the same block, not more notes.
      merged.filter((b, i) =>
        item.blocks![i] === "audio" ? !item.blocks!.includes("score") && merged.indexOf(b) === i : REPEATABLE.includes(b) || merged.indexOf(b) === i,
      ),
    );
  }
  const list: BlockId[] = [];
  for (let i = 0; i < videosOf(item).length; i++) list.push("video");
  for (const v of scoresOf(item)) if (hasScore(v)) list.push("score");
  if (item.theory) list.push("board");
  if (hasTempo(item)) list.push("metronome");
  if (item.notes || item.description) list.push("notes");
  return list;
}

export const hasBlock = (item: Item, id: BlockId) => blocksOf(item).includes(id);

/**
 * Takes away the block at `index` of blocksOf(). A video's block takes its video with it, a block of further notes
 * its notes (the caller deletes their files); the first notes, with others after them, make way for the next ones
 * (the caller moves that set's files to the item's own). Any other block's content stays in the item, so adding
 * the block back brings it back.
 */
export function removeBlockAtPatch(item: Item, index: number): Partial<Item> {
  const list = blocksOf(item);
  const blocks = list.filter((_, i) => i !== index);
  if (list[index] === "score") {
    const k = nthOf(list, index);
    const more = item.moreScores ?? [];
    if (!more.length) return { blocks };
    if (k > 0) return { blocks, moreScores: more.length > 1 ? more.filter((_, j) => j !== k - 1) : undefined };
    const { id: _, ...next } = more[0];
    const cleared = Object.fromEntries(SCORE_KEYS.map((key) => [key, undefined])) as Partial<Item>;
    return { blocks, ...cleared, ...next, moreScores: more.length > 1 ? more.slice(1) : undefined };
  }
  if (list[index] !== "video") return { blocks };
  const k = nthOf(list, index);
  const videos = videosOf(item);
  return k < videos.length ? { blocks, ...videosPatch(videos.filter((_, j) => j !== k)) } : { blocks };
}

/** Adds a block at the end, with sensible starting values; a repeatable one adds one more of its kind. */
export function addBlockPatch(item: Item, id: BlockId, newId = () => `s${Date.now().toString(36)}`): Partial<Item> {
  const had = blocksOf(item);
  const blocks = [...had.filter((b) => b !== id || REPEATABLE.includes(id)), id];
  switch (id) {
    case "score":
      // More notes: an empty set of their own, filled in their block.
      return had.includes("score") ? { blocks, moreScores: [...(item.moreScores ?? []), { id: newId() }] } : { blocks };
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
    return [...new Set(blocksOf(item))].filter(
      (b): b is Material => (b === "video" && videosOf(item).length > 0) || (b === "score" && scoresOf(item).some(hasScore)) || (b === "board" && !!item.theory),
    );
  const b = blocksOf(item);
  const scores = b.includes("score") ? scoresOf(item) : [];
  const tab = scores.some((v) => v.tab || v.tabFile);
  const recording = scores.some((v) => v.audioFile);
  const list: Material[] = [];
  if (scores.some((v) => (v.tab || v.tabFile) && v.audioFile)) list.push("score");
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

/** A name for an item left untitled: "Упражнение 7", "Лик 2". */
export const defaultTitle = (items: Item[], type: ItemType) => `${kindOf(type).title} ${items.filter((i) => i.type === type).length + 1}`;
