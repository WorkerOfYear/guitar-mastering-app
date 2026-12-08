import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { FileMusic, Globe, Upload, Video, X } from "lucide-react";
import { Button, Input } from "@/components/ui";
import { haptic } from "@/app/telegram";
import { cn } from "@/lib/utils";
import { TAB_ACCEPT, TAB_MAX } from "./MediaCard";
import { TabSearch } from "./TabSearch";
import { nthOf, sameVideo } from "@/lib/library";
import { parseVideo } from "@/lib/videoLink";
import { withScheme } from "@/lib/youtubeLink";
import type { BlockId, VideoLink } from "@/shared/types";

// Pieces of the "new exercise" and "new piece" forms.

/** Checks a picked file's size before taking it. */
export const pickFile = (max: number, set: (f: File) => void, tooBig: string) => (f: File) => (f.size > max ? toast.error(tooBig) : set(f));

export function VideoField({
  value,
  onChange,
  error,
  onRemove,
  autoFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  error: boolean;
  onRemove?: () => void;
  autoFocus?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Video className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input
            autoFocus={autoFocus}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            inputMode="url"
            placeholder="Ссылка YouTube (можно с таймкодом) или Instagram"
            className="pl-10 text-sm"
          />
        </div>
        {onRemove && (
          <Button variant="ghost" size="icon" aria-label="Убрать ссылку" onClick={onRemove} className="shrink-0">
            <X />
          </Button>
        )}
      </div>
      {error && <p className="px-1 text-xs text-guide">Не похоже на ссылку YouTube или Instagram</p>}
    </div>
  );
}

/**
 * The blocks of a new item's form: one "Видео" block per link (as on the card), the others once each.
 * `urls[k]` is what the k-th video block holds.
 */
export function useFormBlocks() {
  const [blocks, setBlocks] = useState<BlockId[]>([]);
  const [urls, setUrls] = useState<string[]>([]);
  const parsed = urls.map((u) => (u.trim() ? parseVideo(u) : null));
  const found: { video: VideoLink; link: string }[] = [];
  parsed.forEach((v, i) => {
    if (v && !found.some((f) => sameVideo(f.video, v))) found.push({ video: v, link: withScheme(urls[i]) });
  });
  return {
    blocks,
    has: (b: BlockId) => blocks.includes(b),
    add: (id: BlockId) => {
      setBlocks((b) => [...b, id]);
      if (id === "video") setUrls((u) => [...u, ""]);
    },
    removeAt: (i: number) => {
      if (blocks[i] === "video") {
        const k = nthOf(blocks, i);
        setUrls((u) => u.filter((_, j) => j !== k));
      }
      setBlocks((b) => b.filter((_, j) => j !== i));
    },
    urls,
    /** Props for the k-th video block's field */
    field: (k: number) => ({
      value: urls[k] ?? "",
      onChange: (v: string) => setUrls((u) => u.map((x, j) => (j === k ? v : x))),
      error: !!urls[k]?.trim() && !parsed[k],
    }),
    /** Some field holds something that isn't a video link */
    error: urls.some((u, i) => !!u.trim() && !parsed[i]),
    /** The videos, without repeats, in the order typed */
    videos: found.map((f) => f.video),
    links: found.map((f) => f.link),
    first: found[0] as { video: VideoLink; link: string } | undefined,
    /** The blocks to store: a "Видео" block per video (one stays, waiting for its link, when none was typed) */
    finalBlocks: () => {
      let keep = Math.max(found.length, 1);
      return blocks.filter((b) => b !== "video" || keep-- > 0);
    },
  };
}

/** Blocks a new item's form takes more than one of: videos (more notes are added on the card). */
export const FORM_REPEAT: BlockId[] = ["video"];

/** A form block's title: "Видео 2" when there are several videos. */
export const formBlockTitle = (blocks: BlockId[], i: number) =>
  blocks[i] === "video" && blocks.filter((b) => b === "video").length > 1 ? `Видео ${nthOf(blocks, i) + 1}` : undefined;

/** Own file, or a search that opens tabs and scores on their sites. Both stay mounted: switching back keeps the results and the chosen file. */
export function ScoreFields({
  file,
  onFile,
  query,
  auto,
  initialMode = "file",
}: {
  file: File | null;
  onFile: (f: File | null) => void;
  query: string;
  auto: boolean;
  initialMode?: "file" | "search";
}) {
  const [mode, setMode] = useState(initialMode);
  return (
    <>
      <div role="radiogroup" aria-label="Ноты" className="grid grid-cols-2 gap-2">
        <SourceTile active={mode === "file"} onClick={() => setMode("file")} icon={<Upload />} title="Загрузить" sub="Guitar Pro, MusicXML" />
        <SourceTile active={mode === "search"} onClick={() => setMode("search")} icon={<Globe />} title="Найти в интернете" sub="Songsterr, UG, MuseScore" />
      </div>
      <div hidden={mode !== "file"}>
        <FileField icon={<FileMusic />} file={file} accept={TAB_ACCEPT} onFile={pickFile(TAB_MAX, onFile, "Файл больше 5 МБ — это точно ноты?")} onClear={() => onFile(null)}>
          Выбрать файл (.gp, .gp5, .gpx, .musicxml, .mxl)
        </FileField>
      </div>
      <div hidden={mode !== "search"}>
        <TabSearch query={query} auto={auto} />
      </div>
    </>
  );
}

/** One of two options (play-along source, where the tab comes from), picked like a radio button. */
export function SourceTile({ active, onClick, icon, title, sub }: { active: boolean; onClick: () => void; icon: ReactNode; title: string; sub: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={() => {
        haptic();
        onClick();
      }}
      className={cn(
        "flex flex-col items-center gap-1 rounded-2xl border px-2 py-3 text-center transition-[background-color,border-color,transform] active:scale-[0.98] [&_svg]:size-6",
        active ? "border-accent bg-accent/10 text-fg" : "border-line text-muted",
      )}
    >
      <span className={active ? "text-accent" : ""}>{icon}</span>
      <span className="text-sm font-semibold text-fg">{title}</span>
      <span className="text-[11px] leading-tight">{sub}</span>
    </button>
  );
}

/** A chosen file with a remove button, or a dashed button to choose one. */
export function FileField({
  icon,
  file,
  accept,
  onFile,
  onClear,
  children,
}: {
  icon: ReactNode;
  file: File | null;
  accept: string;
  onFile: (f: File) => void;
  onClear: () => void;
  children: ReactNode;
}) {
  if (file)
    return (
      <div className="flex h-12 items-center gap-2 rounded-2xl bg-surface-2/60 pl-4 pr-1 text-sm [&_svg]:size-4">
        <span className="shrink-0 text-accent">{icon}</span>
        <span className="min-w-0 flex-1 truncate">{file.name}</span>
        <Button variant="ghost" size="icon-sm" aria-label="Убрать файл" onClick={onClear}>
          <X />
        </Button>
      </div>
    );
  return (
    <label className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-line px-3 py-2 text-center text-sm font-semibold transition-colors hover:bg-surface-2 active:scale-[0.99]">
      <Upload className="size-4 shrink-0 text-muted" />
      <span>{children}</span>
      <input type="file" accept={accept} hidden onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
    </label>
  );
}
