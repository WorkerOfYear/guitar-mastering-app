import { useState } from "react";
import { useLocation } from "react-router-dom";
import { Check, Copy, ExternalLink, MoreHorizontal, Pencil, RefreshCw, Video, X } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { toast } from "sonner";
import { Button, Input, NumberField, SectionTitle, Textarea } from "@/components/ui";
import { ItemBoard } from "@/components/fretboard/ItemBoard";
import { DEFAULT_BOARD, TheoryPicker } from "@/components/fretboard/TheoryPicker";
import { VideoPlayer } from "@/components/video/VideoPlayer";
import { addBlockPatch, blocksOf, isExercise, nthOf, removeBlockAtPatch, sameVideo, scoresOf, videosOf, videosPatch } from "@/lib/library";
import { choiceOf, theoryView } from "@/music/theoryView";
import { withScheme } from "@/lib/youtubeLink";
import { parseVideo, videoShortUrl, videoSite } from "@/lib/videoLink";
import { deleteAudioFile, deleteTabFile, deleteVideoFile, loadAudioFile, loadTabFile, saveAudioFile, saveTabFile } from "@/lib/tabFiles";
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
  // Open blocks by kind and number ("video:1" is the second video), so each video folds on its own.
  const keyAt = (i: number) => `${blocks[i]}:${nthOf(blocks, i)}`;
  const [open, setOpen] = useState<string[]>(() => (fresh ? blocks.map((_, i) => keyAt(i)) : []));
  const toggle = (key: string) => setOpen((o) => (o.includes(key) ? o.filter((x) => x !== key) : [...o, key]));
  const videos = videosOf(item);
  const count = (id: BlockId) => blocks.filter((b) => b === id).length;
  const scores = scoresOf(item);
  // The video block whose link is being replaced (by its number among the videos).
  const [replacing, setReplacing] = useState<number | null>(null);
  const remove = async (i: number) => {
    setReplacing(null);
    if (blocks[i] === "video" && videos[nthOf(blocks, i)]) void deleteVideoFile(item.id, videos[nthOf(blocks, i)]);
    // Notes with others after them: their files go; the first notes take the next ones' files in their place.
    if (blocks[i] === "score" && scores.length > 1) {
      const k = nthOf(blocks, i);
      if (k === 0) await moveScoreFiles(scores[1], item.id);
      else void Promise.all([deleteTabFile(scores[k].id), deleteAudioFile(scores[k].id)]);
    }
    // The blocks after it move up by one: so do their open marks.
    const id = blocks[i];
    const k = nthOf(blocks, i);
    setOpen((o) =>
      o.flatMap((key) => {
        const [kind, n] = key.split(":");
        if (kind !== id) return [key];
        const m = Number(n);
        return m === k ? [] : [m > k ? `${kind}:${m - 1}` : key];
      }),
    );
    update(removeBlockAtPatch(item, i));
  };
  return (
    <section>
      <SectionTitle>Из чего состоит</SectionTitle>
      <div className="space-y-2">
        {blocks.map((id, i) => {
          const k = nthOf(blocks, i);
          return (
            <BlockShell
              key={keyAt(i)}
              id={id}
              title={count(id) > 1 ? `${id === "video" ? "Видео" : "Табы и ноты"} ${k + 1}` : undefined}
              open={open.includes(keyAt(i))}
              onToggle={() => toggle(keyAt(i))}
              summary={blockSummary(id, item, k)}
              onRemove={() => void remove(i)}
              actions={
                id === "video" &&
                videos[k] && (
                  <VideoMenu
                    item={item}
                    video={videos[k]}
                    onReplace={() => {
                      setReplacing(k);
                      setOpen((o) => (o.includes(keyAt(i)) ? o : [...o, keyAt(i)]));
                    }}
                  />
                )
              }
            >
              {id === "video" ? (
                <VideoBlock item={item} update={update} n={k} replacing={replacing === k} onReplacing={(on) => setReplacing(on ? k : null)} />
              ) : (
                <BlockBody id={id} item={item} update={update} n={k} />
              )}
            </BlockShell>
          );
        })}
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
            // A "Видео" block still waiting for its link: open that one instead of adding another empty one.
            const waiting = id === "video" && count("video") > videos.length;
            const key = `${id}:${waiting ? videos.length : count(id)}`;
            if (!waiting) update(addBlockPatch(item, id));
            setOpen((o) => (o.includes(key) ? o : [...o, key]));
          }}
        />
      </div>
    </section>
  );
}

/** What a folded block holds, in a few words. */
function blockSummary(id: BlockId, item: Item, n: number): string {
  switch (id) {
    case "video": {
      const v = videosOf(item)[n];
      return v ? `${videoSite(v)}${v.start ? ` с ${Math.floor(v.start / 60)}:${String(Math.floor(v.start % 60)).padStart(2, "0")}` : ""}` : "ссылка не добавлена";
    }
    case "audio":
      return item.audioFile?.name ?? "файл не загружен";
    case "score": {
      const s = scoresOf(item)[n] ?? item;
      return s.tabFile?.name ?? (s.tab ? "табы упражнения" : (s.audioFile?.name ?? "файл не загружен"));
    }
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

function BlockBody({ id, item, update, n }: { id: BlockId; item: Item; update: (patch: Partial<Item>) => void; n: number }) {
  switch (id) {
    case "video":
      return <VideoBlock item={item} update={update} n={n} />;
    case "score":
      // The recording is bound to the tabs here (for pieces and exercises alike).
      return <MediaCard item={scoresOf(item)[n] ?? item} part="score" />;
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
 * One video block: the item's `n`-th video with "Заменить", or, past the last video, the field for a new link
 * (saved as the next video). Each video has a block of its own; the bin on the block takes the video away.
 */
export function VideoBlock({
  item,
  update,
  n = 0,
  replacing = false,
  onReplacing = () => {},
}: {
  item: Item;
  update: (patch: Partial<Item>) => void;
  n?: number;
  /** The field for another link is shown instead of the video (asked for from the block's menu) */
  replacing?: boolean;
  onReplacing?: (on: boolean) => void;
}) {
  const videos = videosOf(item);
  const v = videos[n];
  const setReplacing = onReplacing;

  /** Stores the list; a new link also goes into the item's links. */
  const store = (list: VideoLink[], link: string) =>
    update({ ...videosPatch(list), ...(!item.links.includes(link) ? { links: [...item.links, link] } : {}) });
  const save = (x: VideoLink, link: string) => {
    if (!v) store([...videos, x], link);
    else {
      if (!sameVideo(v, x)) void deleteVideoFile(item.id, v);
      store(
        videos.map((y, j) => (j === n ? x : y)),
        link,
      );
    }
    setReplacing(false);
  };
  const taken = (x: VideoLink) => videos.some((y, j) => j !== n && sameVideo(y, x));

  if (!v || replacing)
    return <VideoLinkField autoFocus={replacing} taken={taken} onSave={save} onCancel={replacing ? () => setReplacing(false) : undefined} />;
  return <VideoPlayer itemId={item.id} video={v} playing={false} />;
}

/** The link a video was added from (kept in the item's links), else a short one to it. */
export const videoLinkOf = (item: Item, v: VideoLink) =>
  item.links.find((l) => {
    const x = parseVideo(l);
    return !!x && sameVideo(x, v);
  }) ?? `https://${videoShortUrl(v)}`;

const MENU_ITEM =
  "flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-sm outline-none data-[highlighted]:bg-surface-2 [&_svg]:size-4 [&_svg]:text-muted";

/** A video block's "⋯": open the video where it came from, copy its link, put another video in its place. */
function VideoMenu({ item, video, onReplace }: { item: Item; video: VideoLink; onReplace: () => void }) {
  const link = videoLinkOf(item, video);
  const [copied, setCopied] = useState(false);
  const copy = () =>
    void copyText(link).then((ok) => {
      if (!ok) return toast.error("Не удалось скопировать", { description: link });
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="Ещё о видео" title="Ссылка и замена" className="size-9 text-muted">
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          className="z-50 w-64 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-line bg-surface p-1.5 text-fg shadow-xl"
        >
          {/* The link, cut to the menu's width, and copying it right there (the menu stays open). */}
          <div className="flex min-w-0 items-center gap-1 pb-1 pl-3">
            <span className="min-w-0 flex-1 truncate text-xs text-muted" title={link}>
              {link.replace(/^https?:\/\/(www\.)?/, "")}
            </span>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={copied ? "Скопировано" : "Скопировать ссылку"}
              title={copied ? "Скопировано" : "Скопировать ссылку"}
              onClick={copy}
              className="size-8 shrink-0 text-muted"
            >
              {copied ? <Check className="size-4 text-accent" /> : <Copy className="size-4" />}
            </Button>
          </div>
          <DropdownMenu.Item onSelect={() => window.open(link, "_blank", "noopener")} className={MENU_ITEM}>
            <ExternalLink /> Открыть в {videoSite(video)}
          </DropdownMenu.Item>
          <DropdownMenu.Item onSelect={onReplace} className={MENU_ITEM}>
            <RefreshCw /> Заменить видео
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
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

/** Puts a set of notes' files in place of the item's own (the first notes, removed, make way for the next). */
async function moveScoreFiles(from: Item, to: string) {
  const [tab, audio] = await Promise.all([from.tabFile ? loadTabFile(from.id) : null, from.audioFile ? loadAudioFile(from.id) : null]);
  await Promise.all([tab ? saveTabFile(to, tab) : deleteTabFile(to), audio ? saveAudioFile(to, audio) : deleteAudioFile(to)]);
  await Promise.all([deleteTabFile(from.id), deleteAudioFile(from.id)]);
}

/** Copies text; where the clipboard API is refused (some in-app browsers), through a hidden field. */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const field = document.createElement("textarea");
    field.value = text;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.appendChild(field);
    field.select();
    try {
      return document.execCommand("copy");
    } catch {
      return false;
    } finally {
      field.remove();
    }
  }
}
