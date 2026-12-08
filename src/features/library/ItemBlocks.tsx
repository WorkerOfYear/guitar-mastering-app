import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { Check, Pencil, Plus, RefreshCw, Trash2, Video, X } from "lucide-react";
import { Button, Input, NumberField, SectionTitle, Textarea } from "@/components/ui";
import { ItemBoard } from "@/components/fretboard/ItemBoard";
import { DEFAULT_BOARD, TheoryPicker } from "@/components/fretboard/TheoryPicker";
import { VideoPlayer } from "@/components/video/VideoPlayer";
import { addBlockPatch, blocksOf, isExercise, removeBlockPatch, sameVideo, videosOf, videosPatch } from "@/lib/library";
import { choiceOf, theoryView } from "@/music/theoryView";
import { withScheme } from "@/lib/youtubeLink";
import { parseVideo, videoSite } from "@/lib/videoLink";
import { deleteVideoFile } from "@/lib/tabFiles";
import { useData } from "@/store/data";
import type { BlockId, Item, VideoLink } from "@/shared/types";
import { BlockPicker, BlockShell, EXERCISE_BLOCKS, PIECE_BLOCKS } from "./blocks";
import { MediaCard } from "./MediaCard";
import { TakesList } from "./Takes";

/**
 * The card body of an exercise or a piece: its blocks in order, folded, then chips to add more.
 * A block just added opens; right after the item is created they all start open, so whatever runs inside
 * them (taking the sound from the video, sections from the notes file) gets going.
 */
export function ItemBlocks({ item }: { item: Item }) {
  const { updateItem } = useData();
  const update = (patch: Partial<Item>) => updateItem(item.id, patch);
  const blocks = blocksOf(item);
  const piece = !isExercise(item);
  const fresh = !!(useLocation().state as { fresh?: boolean } | null)?.fresh;
  const [open, setOpen] = useState<BlockId[]>(() => (fresh ? blocks : []));
  const toggle = (id: BlockId) => setOpen((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]));
  // "Ещё видео" on a block that is there: it opens with a field for one more (a new count each press).
  const [adding, setAdding] = useState(0);
  return (
    <section>
      <SectionTitle>Из чего состоит</SectionTitle>
      <div className="space-y-2">
        {blocks.map((id) => (
          <BlockShell
            key={id}
            id={id}
            open={open.includes(id)}
            onToggle={() => toggle(id)}
            summary={blockSummary(id, item)}
            onRemove={() => update(removeBlockPatch(item, id))}
          >
            <BlockBody id={id} item={item} update={update} adding={adding} />
          </BlockShell>
        ))}
        {!blocks.length && (
          <p className="px-1 text-sm text-muted">
            {piece ? "Собери произведение из блоков: видео, запись, ноты и другие." : "Собери упражнение из блоков: видео, ноты, гриф, метроном и другие."}
          </p>
        )}
      </div>
      <div className="pt-3">
        <BlockPicker
          from={piece ? PIECE_BLOCKS : EXERCISE_BLOCKS}
          have={blocks}
          onAdd={(id) => {
            if (blocks.includes(id)) setAdding((n) => n + 1);
            else update(addBlockPatch(item, id));
            setOpen((o) => (o.includes(id) ? o : [...o, id]));
          }}
        />
      </div>
    </section>
  );
}

/** What a folded block holds, in a few words. */
function blockSummary(id: BlockId, item: Item): string {
  switch (id) {
    case "video": {
      const videos = videosOf(item);
      if (videos.length > 1) return `${videos.length} видео: ${[...new Set(videos.map(videoSite))].join(", ")}`;
      const v = videos[0];
      return v ? `${videoSite(v)}${v.start ? ` с ${Math.floor(v.start / 60)}:${String(Math.floor(v.start % 60)).padStart(2, "0")}` : ""}` : "ссылка не добавлена";
    }
    case "audio":
      return item.audioFile?.name ?? "файл не загружен";
    case "score":
      return item.tabFile?.name ?? (item.tab ? "табы упражнения" : (item.audioFile?.name ?? "файл не загружен"));
    case "board":
      return item.theory ? theoryView(choiceOf(item.theory)).title : "гамма не выбрана";
    case "metronome":
      return `${item.startBpm ?? "—"} → ${item.targetBpm ?? "—"} bpm`;
    case "notes":
      return (item.notes ?? item.description ?? "").trim().split("\n")[0] || "пока пусто";
    case "recorder":
      return "записи твоей игры";
  }
}

function BlockBody({ id, item, update, adding }: { id: BlockId; item: Item; update: (patch: Partial<Item>) => void; adding: number }) {
  switch (id) {
    case "video":
      return <VideoBlock item={item} update={update} adding={adding} />;
    case "score":
      // The recording is bound to the tabs here (for pieces and exercises alike).
      return <MediaCard item={item} part="score" />;
    case "board":
      return <BoardBlock item={item} update={update} />;
    case "metronome":
      return <MetronomeBlock item={item} update={update} />;
    case "notes":
      return (
        <div>
          <Textarea
            value={item.notes ?? item.description ?? ""}
            onChange={(e) => update({ notes: e.target.value, description: undefined })}
            rows={4}
            placeholder="Что получается, где ошибаюсь, на что обратить внимание"
          />
        </div>
      );
    case "recorder":
      return (
        <div>
          <TakesList itemId={item.id} />
        </div>
      );
  }
}

/**
 * The item's videos, one under another, each can be replaced or removed; under them "Ещё видео" adds one more.
 * With none yet, the field for the first link. `adding` changes when the block's chip asks for one more video.
 */
export function VideoBlock({ item, update, adding = 0 }: { item: Item; update: (patch: Partial<Item>) => void; adding?: number }) {
  const videos = videosOf(item);
  const [replacing, setReplacing] = useState<number | null>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    if (adding) setMore(true);
  }, [adding]);

  /** Stores the list; a new link also goes into the item's links. */
  const store = (list: VideoLink[], link?: string) =>
    update({ ...videosPatch(list), ...(link && !item.links.includes(link) ? { links: [...item.links, link] } : {}) });
  const add = (v: VideoLink, link: string) => {
    store([...videos, v], link);
    setMore(false);
  };
  const replace = (i: number, v: VideoLink, link: string) => {
    if (!sameVideo(videos[i], v)) void deleteVideoFile(item.id, videos[i]);
    store(videos.map((x, j) => (j === i ? v : x)), link);
    setReplacing(null);
  };
  const remove = (i: number) => {
    void deleteVideoFile(item.id, videos[i]);
    store(videos.filter((_, j) => j !== i));
  };
  const taken = (v: VideoLink, except?: number) => videos.some((x, j) => j !== except && sameVideo(x, v));

  return (
    <div className="space-y-4">
      {videos.map((v, i) => (
        <div key={`${v.youtubeId ?? v.instagramId}-${i}`} className="space-y-2">
          {videos.length > 1 && (
            <p className="px-1 text-xs font-semibold text-muted">
              Видео {i + 1} · {videoSite(v)}
            </p>
          )}
          <VideoPlayer itemId={item.id} video={v} playing={false} />
          {replacing === i ? (
            <VideoLinkField autoFocus taken={(x) => taken(x, i)} onSave={(x, link) => replace(i, x, link)} onCancel={() => setReplacing(null)} />
          ) : (
            <div className="flex gap-2">
              <Button variant="ghost" size="sm" onClick={() => setReplacing(i)} className="flex-1">
                <RefreshCw className="size-4" /> Заменить
              </Button>
              <Button variant="destructive-ghost" size="sm" onClick={() => remove(i)} className="flex-1">
                <Trash2 className="size-4" /> Убрать
              </Button>
            </div>
          )}
        </div>
      ))}
      {!videos.length || more ? (
        <VideoLinkField autoFocus={more} taken={(x) => taken(x)} onSave={add} onCancel={videos.length ? () => setMore(false) : undefined} />
      ) : (
        <Button variant="dashed" size="sm" onClick={() => setMore(true)} className="w-full">
          <Plus className="size-4" /> Ещё видео
        </Button>
      )}
    </div>
  );
}

/** A field for a video link with a save button; says when the link isn't a video or the video is already there. */
function VideoLinkField({
  onSave,
  onCancel,
  taken,
  autoFocus,
}: {
  onSave: (video: VideoLink, link: string) => void;
  onCancel?: () => void;
  taken: (video: VideoLink) => boolean;
  autoFocus?: boolean;
}) {
  const [url, setUrl] = useState("");
  const parsed = url.trim() ? parseVideo(url) : null;
  const dup = !!parsed && taken(parsed);
  const save = () => {
    if (!parsed || dup) return;
    onSave(parsed, withScheme(url));
    setUrl("");
  };
  return (
    <div className="space-y-1.5">
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Video className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input
            autoFocus={autoFocus}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") save();
              if (e.key === "Escape") onCancel?.();
            }}
            inputMode="url"
            placeholder="Ссылка YouTube (можно с таймкодом) или Instagram"
            className="h-12 pl-10 text-sm"
          />
        </div>
        <Button variant="secondary" size="icon" aria-label="Сохранить видео" onClick={save} className="size-12">
          <Check />
        </Button>
        {onCancel && (
          <Button variant="ghost" size="icon" aria-label="Отмена" onClick={onCancel} className="size-12">
            <X />
          </Button>
        )}
      </div>
      {!!url.trim() && !parsed && <p className="px-1 text-xs text-guide">Не похоже на ссылку YouTube или Instagram</p>}
      {dup && <p className="px-1 text-xs text-guide">Это видео уже есть</p>}
    </div>
  );
}

function BoardBlock({ item, update }: { item: Item; update: (patch: Partial<Item>) => void }) {
  const [edit, setEdit] = useState(!item.theory);
  const link = item.theory ?? DEFAULT_BOARD;
  return (
    <div className="space-y-2">
      {edit && (
        <div className="space-y-2">
          <TheoryPicker value={link} onChange={(theory) => update({ theory })} />
          <Button
            variant="secondary"
            onClick={() => {
              if (!item.theory) update({ theory: link });
              setEdit(false);
            }}
            className="w-full"
          >
            <Check /> Готово
          </Button>
        </div>
      )}
      {item.theory && <ItemBoard link={item.theory} />}
      {!edit && (
        <Button variant="ghost" size="sm" onClick={() => setEdit(true)} className="w-full">
          <Pencil className="size-4" /> Изменить гамму или аккорд
        </Button>
      )}
    </div>
  );
}

type Tempo = Pick<Item, "startBpm" | "targetBpm">;

/** Start and target tempo. No rhythm here: it can change even within one exercise, it's set on the metronome. */
export function MetronomeBlock({ item, update }: { item: Tempo; update: (patch: Partial<Tempo>) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <NumberField label="Начать с, bpm" min={0} value={item.startBpm ?? 0} onChange={(v) => update({ startBpm: v || null })} />
      <NumberField label="Цель, bpm" min={0} value={item.targetBpm ?? 0} onChange={(v) => update({ targetBpm: v || null })} />
    </div>
  );
}
