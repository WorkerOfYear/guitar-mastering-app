import { useEffect, useRef, useState, type RefObject } from "react";
import { ExternalLink, LoaderCircle } from "lucide-react";
import type { PlayerControl } from "@/components/tab/TabPlayer";
import type { VideoLink } from "@/shared/types";
import { loadInstagramVideo, youtubeVideoUrl } from "@/lib/tabFiles";
import { YouTubePlayer } from "./YouTubePlayer";

// The item's video, controlled from outside like the tab player, in the app's own <video>: Instagram as an mp4 the server
// downloaded (kept on the device too), YouTube as an mp4 the server downloaded and streams. Until the server has the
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

/** A plain <video> with the controls the session uses. */
function OwnVideo({ url, playing, onBlocked, control, start = 0, vertical }: Own & { url: string; start?: number; vertical?: boolean }) {
  const el = useRef<HTMLVideoElement>(null);
  const blocked = useRef(onBlocked);
  blocked.current = onBlocked;

  useEffect(() => {
    if (control) control.current = { resume: () => void el.current?.play() };
  }, [control]);

  useEffect(() => {
    const v = el.current;
    if (!v) return;
    if (!playing) {
      v.pause();
      return;
    }
    // Mobile browsers may refuse to start a video with sound without a tap: the session then offers one.
    v.play().then(
      () => blocked.current?.(false),
      () => blocked.current?.(true),
    );
  }, [playing, url]);

  const seekToStart = () => {
    if (start > 0 && el.current && el.current.currentTime < 1) el.current.currentTime = start;
  };

  if (vertical)
    return (
      <div className="flex justify-center">
        <video ref={el} src={url} playsInline controls loop preload="auto" className="max-h-[70vh] max-w-full rounded-3xl border border-line bg-black" />
      </div>
    );
  return (
    <video
      ref={el}
      src={url}
      playsInline
      controls
      preload="metadata"
      onLoadedMetadata={seekToStart}
      className="aspect-video w-full rounded-3xl border border-line bg-black"
    />
  );
}

function YouTubeVideo({ itemId, videoId, start, ...own }: Own & { itemId: string; videoId: string; start?: number }) {
  // undefined: asking the server; null: not downloaded yet (or it failed) — YouTube's player meanwhile.
  const [url, setUrl] = useState<string | null | undefined>(undefined);
  const [note, setNote] = useState("");

  useEffect(() => {
    let cancelled = false;
    youtubeVideoUrl(itemId, videoId)
      .then((u) => {
        if (cancelled) return;
        setUrl(u);
        if (!u) setNote("Видео скачивается на сервер — в следующий раз откроется в плеере приложения.");
      })
      .catch((e: Error) => {
        if (cancelled) return;
        setUrl(null);
        setNote(`Не удалось скачать видео на сервер: ${e.message}`);
      });
    return () => {
      cancelled = true;
    };
  }, [itemId, videoId]);

  if (url === undefined)
    return (
      <div className="flex aspect-video w-full items-center justify-center rounded-3xl border border-line bg-black/80 text-white/70">
        <LoaderCircle className="size-6 animate-spin" />
      </div>
    );
  if (url) return <OwnVideo url={url} start={start} {...own} />;
  return (
    <div className="space-y-1.5">
      <YouTubePlayer videoId={videoId} start={start} {...own} />
      {note && <p className="px-1 text-xs text-muted">{note}</p>}
    </div>
  );
}

function InstagramPlayer({ itemId, code, ...own }: Own & { itemId: string; code: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let u = "";
    let cancelled = false;
    loadInstagramVideo(itemId, code)
      .then((data) => {
        if (cancelled) return;
        u = URL.createObjectURL(new Blob([data], { type: "video/mp4" }));
        setUrl(u);
      })
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
      if (u) URL.revokeObjectURL(u);
    };
  }, [itemId, code]);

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
  return <OwnVideo url={url} vertical {...own} />;
}
