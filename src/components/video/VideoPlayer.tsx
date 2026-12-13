import { useEffect, useRef, useState, type RefObject } from "react";
import { ExternalLink, LoaderCircle, Play, TriangleAlert } from "lucide-react";
import type { PlayerControl } from "@/components/tab/TabPlayer";
import type { VideoLink } from "@/shared/types";
import { instagramVideo, keepInstagramVideo, youtubeVideo, type VideoProgress } from "@/lib/tabFiles";
import { YouTubePlayer } from "./YouTubePlayer";
import { OwnVideo } from "./OwnVideo";

// The item's video, controlled from outside like the tab player, in the app's own <video>: both as an mp4 the server
// downloaded and streams (Instagram's is then kept on the device too). Until the server has the
// YouTube video (the first look starts the download) or if it can't get it, YouTube's own IFrame player.

interface Props {
  /** The library item the video belongs to (downloaded videos are stored with it) */
  itemId: string;
  video: VideoLink;
  playing: boolean;
  onBlocked?: (blocked: boolean) => void;
  control?: RefObject<PlayerControl | null>;
}

export function VideoPlayer({ itemId, video, playing, onBlocked, control }: Props) {
  if (video.instagramId !== undefined)
    return <InstagramPlayer key={video.instagramId} itemId={itemId} code={video.instagramId} playing={playing} onBlocked={onBlocked} control={control} />;
  return <YouTubeVideo key={video.youtubeId} itemId={itemId} videoId={video.youtubeId} start={video.start} playing={playing} onBlocked={onBlocked} control={control} />;
}

type Own = Omit<Props, "video" | "itemId">;

function YouTubeVideo({ itemId, videoId, start, ...own }: Own & { itemId: string; videoId: string; start?: number }) {
  // undefined: asking the server; null: not downloaded yet (or it failed) — YouTube's player meanwhile.
  const [url, setUrl] = useState<string | null | undefined>(undefined);
  const [note, setNote] = useState("");
  // The video is over the server's limits: it always plays through YouTube.
  const [tooBig, setTooBig] = useState(false);
  // While the server downloads it: how far it has got (a badge on YouTube's player), asked every 2 seconds.
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState<VideoProgress>(null);
  // Downloaded while YouTube's player was on: the badge offers the app's player instead of switching under the user.
  const [ready, setReady] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let timer = 0;
    let waited = false;
    const ask = () =>
      youtubeVideo(itemId, videoId)
        .then((r) => {
          if (cancelled) return;
          if ("url" in r) {
            setDownloading(false);
            if (waited) setReady(r.url);
            else setUrl(r.url);
            return;
          }
          waited = true;
          setUrl(null);
          setDownloading(true);
          setProgress(r.progress);
          timer = window.setTimeout(ask, 2000);
        })
        .catch((e: Error & { status?: number }) => {
          if (cancelled) return;
          setUrl(null);
          setDownloading(false);
          setTooBig(e.status === 413);
          setNote(e.status === 413 ? `${e.message} — в приложение такие не скачиваются, играет через YouTube.` : `Не удалось скачать видео на сервер: ${e.message}`);
        });
    void ask();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [itemId, videoId]);

  if (url === undefined)
    return (
      <div className="flex aspect-video w-full items-center justify-center rounded-3xl border border-line bg-black/80 text-white/70">
        <LoaderCircle className="size-6 animate-spin" />
      </div>
    );
  if (url) return <OwnVideo url={url} loopKey={`${itemId}:yt:${videoId}`} start={start} {...own} />;
  return (
    <div className="space-y-1.5">
      <div className="relative">
        <YouTubePlayer videoId={videoId} start={start} {...own} />
        {(downloading || ready) && <DownloadBadge progress={progress} onOpen={ready ? () => setUrl(ready) : undefined} />}
      </div>
      {note &&
        (tooBig ? (
          <p className="flex items-start gap-1.5 px-1 text-xs text-guide">
            <TriangleAlert className="mt-px size-3.5 shrink-0" />
            {note}
          </p>
        ) : (
          <p className="px-1 text-xs text-muted">{note}</p>
        ))}
    </div>
  );
}

function InstagramPlayer({ itemId, code, ...own }: Own & { itemId: string; code: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState("");
  // Played from the server: once it has loaded whole, a copy stays on this device.
  const keep = useRef<(() => void) | null>(null);

  useEffect(() => {
    let blob = "";
    let cancelled = false;
    keep.current = null;
    instagramVideo(itemId, code)
      .then((v) => {
        if (cancelled) return;
        if ("data" in v) {
          blob = URL.createObjectURL(new Blob([v.data], { type: "video/mp4" }));
          setUrl(blob);
          return;
        }
        keep.current = () => void keepInstagramVideo(itemId, code, v).catch(() => undefined); // not kept: it streams again
        setUrl(v.url);
      })
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
      if (blob) URL.revokeObjectURL(blob);
    };
  }, [itemId, code]);

  const loaded = () => {
    keep.current?.();
    keep.current = null;
  };

  if (error)
    return (
      <div className="space-y-2 rounded-3xl border border-line p-4 text-center text-sm">
        <p className="text-guide">Не удалось загрузить видео из Instagram: {error}</p>
        <a href={`https://www.instagram.com/reel/${code}/`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-accent">
          Открыть в Instagram <ExternalLink className="size-4" />
        </a>
      </div>
    );
  if (!url)
    return (
      <div className="mx-auto flex aspect-[9/16] max-h-[70vh] w-full max-w-xs flex-col items-center justify-center gap-2 rounded-3xl border border-line bg-black/80 text-sm text-white/70">
        <LoaderCircle className="size-6 animate-spin" />
        Загружаю видео из Instagram…
      </div>
    );
  return <OwnVideo url={url} loopKey={`${itemId}:ig:${code}`} vertical onLoaded={loaded} {...own} />;
}

const PHASE = { wait: "Готовлю…", download: "", merge: "Склеиваю…", compress: "Сжимаю ", send: "Почти готово" };

/**
 * In the corner of YouTube's player while the server downloads the video: a ring with the percentage (or what it is
 * doing); once it is there, a button that opens it in the app's own player.
 */
function DownloadBadge({ progress, onOpen }: { progress: VideoProgress; onOpen?: () => void }) {
  if (onOpen)
    return (
      <button
        type="button"
        onClick={onOpen}
        title="Видео скачано: открыть в плеере приложения (луп, замедление)"
        className="absolute right-2 top-2 flex h-8 items-center gap-1.5 rounded-full bg-accent px-3 text-xs font-semibold text-white shadow-lg"
      >
        <Play className="size-3.5" fill="currentColor" /> В плеер
      </button>
    );
  const percent = progress?.phase === "download" || progress?.phase === "compress" ? progress.percent : null;
  const r = 6;
  const length = 2 * Math.PI * r;
  return (
    <div
      role="status"
      title="Видео скачивается в приложение — потом в нём будут луп и замедление"
      className="pointer-events-none absolute right-2 top-2 flex h-7 items-center gap-1.5 rounded-full bg-black/70 pl-1.5 pr-2.5 text-xs font-semibold tabular-nums text-white"
    >
      {percent === null ? (
        <LoaderCircle className="size-4 animate-spin" />
      ) : (
        <svg viewBox="0 0 16 16" className="size-4 -rotate-90" aria-hidden>
          <circle cx="8" cy="8" r={r} fill="none" stroke="currentColor" strokeOpacity={0.3} strokeWidth={2.5} />
          <circle cx="8" cy="8" r={r} fill="none" stroke="currentColor" strokeWidth={2.5} strokeDasharray={`${(length * percent) / 100} ${length}`} />
        </svg>
      )}
      {PHASE[progress?.phase ?? "wait"]}
      {percent !== null && `${percent}%`}
    </div>
  );
}
