import { useEffect, useRef, useState, type KeyboardEvent as KeyPress, type PointerEvent as Pointer, type ReactNode, type RefObject } from "react";
import { ArrowLeftToLine, ArrowRightToLine, LoaderCircle, Maximize, Minimize, Pause, Play, Repeat, Volume2, VolumeX } from "lucide-react";
import type { PlayerControl } from "@/components/tab/TabPlayer";
import { cn } from "@/lib/utils";

// The app's own video player (a downloaded YouTube or Instagram video): our controls over a <video>, so the timeline can
// carry a loop — two lines; Space (or play) starts at the first, at the second the video jumps back to the first.
// The lines are kept on this device, per video. Without a loop Space plays / pauses while the player has focus.
// Speed: down to 0.5× to learn a hard part, the pitch kept; also per video, on this device.

interface Range {
  a: number;
  b: number;
}

/** The least gap between the loop lines, seconds */
const GAP = 0.3;
/** A new loop: this long from where the video is */
const FIRST = 10;
/** Controls hide after this long without a touch while playing, ms */
const HIDE = 2500;

/** Speeds to slow a hard part down to (the pitch stays) */
const SPEEDS = [0.5, 0.6, 0.7, 0.75, 0.8, 0.9, 1, 1.25];

const storeKey = (key: string) => `video-loop:${key}`;
const rateKey = (key: string) => `video-rate:${key}`;

function loadRate(key: string): number {
  try {
    const r = Number(localStorage.getItem(rateKey(key)));
    return SPEEDS.includes(r) ? r : 1;
  } catch {
    return 1;
  }
}

function loadRange(key: string): Range | null {
  try {
    const r = JSON.parse(localStorage.getItem(storeKey(key)) ?? "null") as Range | null;
    return r && typeof r.a === "number" && typeof r.b === "number" && r.b > r.a ? r : null;
  } catch {
    return null;
  }
}

const clock = (sec: number) => {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** 75.34 → "1:15.3" */
export const tenths = (sec: number) => {
  const t = Math.max(0, Math.round(sec * 10));
  const s = Math.floor(t / 10);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}.${t % 10}`;
};

/** Typing in a field, not playing. */
const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);
};

interface Props {
  url: string;
  /** Which video this is, to keep its loop */
  loopKey: string;
  playing: boolean;
  onBlocked?: (blocked: boolean) => void;
  control?: RefObject<PlayerControl | null>;
  start?: number;
  /** A vertical video (Instagram): no wider than it is, loops whole when there is no loop */
  vertical?: boolean;
  /** The whole video has loaded (called more than once) */
  onLoaded?: () => void;
}

export function OwnVideo({ url, loopKey, playing, onBlocked, control, start = 0, vertical, onLoaded }: Props) {
  const el = useRef<HTMLVideoElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const blocked = useRef(onBlocked);
  blocked.current = onBlocked;

  const [range, setRange] = useState<Range | null>(() => loadRange(loopKey));
  const rangeRef = useRef(range);
  rangeRef.current = range;
  const on = range !== null;
  const [duration, setDuration] = useState(0);
  const [now, setNow] = useState(0);
  const [paused, setPaused] = useState(true);
  const [muted, setMuted] = useState(false);
  const [full, setFull] = useState(false);
  const [shown, setShown] = useState(true);
  const [dragging, setDragging] = useState<"a" | "b" | "seek" | null>(null);
  const [rate, setRate] = useState(() => loadRate(loopKey));
  const [speeds, setSpeeds] = useState(false);
  const hideTimer = useRef(0);

  // ---------- speed: kept per video on this device; a new src resets it, so it's set again on load

  useEffect(() => {
    const v = el.current;
    if (!v) return;
    const apply = () => {
      v.defaultPlaybackRate = rate;
      v.playbackRate = rate;
      v.preservesPitch = true;
    };
    apply();
    v.addEventListener("loadedmetadata", apply);
    try {
      if (rate === 1) localStorage.removeItem(rateKey(loopKey));
      else localStorage.setItem(rateKey(loopKey), String(rate));
    } catch {
      /* private mode: the speed just isn't kept */
    }
    return () => v.removeEventListener("loadedmetadata", apply);
  }, [rate, loopKey]);

  // ---------- outside control (the session)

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

  // ---------- the video's state

  useEffect(() => {
    const v = el.current;
    if (!v) return;
    const dur = () => setDuration(Number.isFinite(v.duration) ? v.duration : 0);
    const time = () => setNow(v.currentTime);
    const state = () => setPaused(v.paused);
    const sound = () => setMuted(v.muted);
    dur();
    time();
    state();
    sound();
    const events: [string, () => void][] = [
      ["durationchange", dur],
      ["loadedmetadata", dur],
      ["timeupdate", time],
      ["seeked", time],
      ["play", state],
      ["pause", state],
      ["volumechange", sound],
    ];
    for (const [e, f] of events) v.addEventListener(e, f);
    const fs = () => setFull(!!document.fullscreenElement && document.fullscreenElement === box.current);
    document.addEventListener("fullscreenchange", fs);
    return () => {
      for (const [e, f] of events) v.removeEventListener(e, f);
      document.removeEventListener("fullscreenchange", fs);
    };
  }, []);

  // ---------- loading: a spinner while there is nothing to show yet, or the connection can't keep up

  const [waiting, setWaiting] = useState(true);
  const loaded = useRef(onLoaded);
  loaded.current = onLoaded;

  useEffect(() => {
    const v = el.current;
    if (!v) return;
    const check = () => {
      // HAVE_CURRENT_DATA shows a picture; playing on needs HAVE_FUTURE_DATA. An error ends the wait too.
      setWaiting(!v.error && v.readyState < (v.paused ? 2 : 3));
      const b = v.buffered;
      if (b.length === 1 && b.start(0) < 0.1 && v.duration > 0 && b.end(0) >= v.duration - 0.1) loaded.current?.();
    };
    check();
    const events = ["loadstart", "loadeddata", "canplay", "canplaythrough", "progress", "suspend", "waiting", "playing", "pause", "seeked", "error"];
    for (const e of events) v.addEventListener(e, check);
    return () => {
      for (const e of events) v.removeEventListener(e, check);
    };
  }, []);

  const seekToStart = () => {
    if (start > 0 && el.current && el.current.currentTime < 1) el.current.currentTime = start;
  };

  // ---------- the loop

  useEffect(() => {
    if (range) localStorage.setItem(storeKey(loopKey), JSON.stringify(range));
    else localStorage.removeItem(storeKey(loopKey));
  }, [loopKey, range]);

  // Every frame while playing: the playhead moves smoothly, and at the second line it's back to the first (timeupdate is too rare).
  useEffect(() => {
    const v = el.current;
    if (!v) return;
    const nativeLoop = v.loop;
    if (on) v.loop = false;
    let frame = 0;
    const tick = () => {
      const r = rangeRef.current;
      if (r && v.currentTime >= r.b) v.currentTime = r.a;
      setNow(v.currentTime);
      if (!v.paused) frame = requestAnimationFrame(tick);
    };
    const play = () => {
      // Started outside the loop (a seek past it, the end): from the first line.
      const r = rangeRef.current;
      if (r && (v.currentTime < r.a - 0.05 || v.currentTime >= r.b)) v.currentTime = r.a;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(tick);
    };
    const ended = () => {
      const r = rangeRef.current;
      if (!r) return;
      v.currentTime = r.a;
      void v.play().catch(() => {});
    };
    // Frames stop in a hidden tab; the sound goes on, so the loop is checked on timeupdate too.
    const late = () => {
      const r = rangeRef.current;
      if (r && v.currentTime >= r.b) v.currentTime = r.a;
    };
    v.addEventListener("play", play);
    v.addEventListener("ended", ended);
    v.addEventListener("timeupdate", late);
    if (!v.paused) play();
    return () => {
      cancelAnimationFrame(frame);
      v.removeEventListener("play", play);
      v.removeEventListener("ended", ended);
      v.removeEventListener("timeupdate", late);
      v.loop = nativeLoop;
    };
  }, [on]);

  /** Playing: pause. Paused: play — from the first line when there is a loop. */
  const toggle = () => {
    const v = el.current;
    if (!v) return;
    if (!v.paused) return v.pause();
    const r = rangeRef.current;
    if (r) v.currentTime = r.a;
    void v.play().catch(() => {});
  };
  const toggleRef = useRef(toggle);
  toggleRef.current = toggle;

  // With a loop Space works anywhere on the page (except fields), ahead of other page keys.
  useEffect(() => {
    if (!on) return;
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat) toggleRef.current();
    };
    // a focused button would otherwise "click" on Space release
    const up = (e: KeyboardEvent) => {
      if (e.code !== "Space" || typing(e.target)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up, true);
    return () => {
      window.removeEventListener("keydown", down, true);
      window.removeEventListener("keyup", up, true);
    };
  }, [on]);

  const toggleLoop = () => {
    if (range) return setRange(null);
    const v = el.current;
    const d = duration || v?.duration || 0;
    if (!d) return;
    const a = Math.min(v?.currentTime ?? 0, Math.max(0, d - FIRST));
    setRange({ a, b: Math.min(d, a + FIRST) });
  };

  /** Moves one loop line, never past the other. */
  const move = (which: "a" | "b", t: number) =>
    setRange((r) => {
      if (!r) return r;
      if (which === "a") return { ...r, a: Math.max(0, Math.min(r.b - GAP, t)) };
      return { ...r, b: Math.min(duration || r.b, Math.max(r.a + GAP, t)) };
    });

  const here = (which: "a" | "b") => () => el.current && move(which, el.current.currentTime);

  // ---------- controls: shown on any touch, hidden a moment later while playing

  const poke = () => {
    setShown(true);
    clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setShown(false), HIDE);
  };
  useEffect(() => () => clearTimeout(hideTimer.current), []);
  const visible = shown || paused || dragging !== null || speeds;

  /** A tap on the picture: with a mouse play / pause; on a touch screen first show the controls. */
  const tapVideo = (e: Pointer) => {
    if (e.pointerType === "mouse" || visible) toggle();
    poke();
  };

  // ---------- the timeline: drag the playhead or a loop line

  const timeAt = (clientX: number) => {
    const r = track.current?.getBoundingClientRect();
    if (!r || !duration) return 0;
    return Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * duration;
  };
  const trackDown = (e: Pointer) => {
    e.preventDefault();
    const handle = (e.target as HTMLElement).closest("[data-handle]")?.getAttribute("data-handle") as "a" | "b" | null;
    const what = handle ?? "seek";
    setDragging(what);
    track.current?.setPointerCapture(e.pointerId);
    if (what === "seek" && el.current) el.current.currentTime = timeAt(e.clientX);
    poke();
  };
  const trackMove = (e: Pointer) => {
    if (!dragging) return;
    const t = timeAt(e.clientX);
    if (dragging === "seek") {
      if (el.current) el.current.currentTime = t;
      setNow(t);
    } else move(dragging, t);
    poke();
  };
  const trackUp = () => setDragging(null);

  // A focused loop line moves with the arrows: 0.1 s, with Shift 1 s.
  const nudge = (which: "a" | "b") => (e: KeyPress) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    e.stopPropagation();
    if (range) move(which, range[which] + (e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 1 : 0.1));
  };

  // The player focused, no loop: Space plays / pauses, arrows step 5 s.
  const keys = (e: KeyPress) => {
    poke();
    if (e.code === "Space") {
      if (on) return; // the page-wide handler has it
      e.preventDefault();
      if (!e.repeat) toggle();
    } else if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && el.current) {
      e.preventDefault();
      el.current.currentTime = Math.max(0, Math.min(duration, el.current.currentTime + (e.key === "ArrowLeft" ? -5 : 5)));
    }
  };

  const fullscreen = () => {
    if (document.fullscreenElement) return void document.exitFullscreen().catch(() => {});
    if (box.current?.requestFullscreen) return void box.current.requestFullscreen().catch(() => {});
    // iPhone: only the video itself goes full screen, with the system's controls (the loop still works).
    (el.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null)?.webkitEnterFullscreen?.();
  };

  const pct = (t: number) => `${duration ? (Math.min(t, duration) / duration) * 100 : 0}%`;
  const line = (which: "a" | "b") =>
    range && (
      <div
        data-handle={which}
        role="slider"
        tabIndex={0}
        aria-label={which === "a" ? "Начало лупа" : "Конец лупа"}
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(range[which])}
        aria-valuetext={tenths(range[which])}
        onKeyDown={nudge(which)}
        className="group/line absolute inset-y-0 z-10 flex w-6 -translate-x-1/2 cursor-ew-resize justify-center outline-none"
        style={{ left: pct(range[which]) }}
      >
        <div className="my-auto h-6 w-1.5 rounded-full bg-accent shadow ring-2 ring-white/90 group-focus-visible/line:ring-4" />
      </div>
    );

  return (
    <div
      ref={box}
      tabIndex={-1}
      onKeyDown={keys}
      onKeyUp={(e) => e.code === "Space" && e.preventDefault()}
      onPointerMove={(e) => e.pointerType === "mouse" && poke()}
      className={cn(
        "relative overflow-hidden rounded-3xl border border-line bg-black outline-none",
        vertical ? "mx-auto w-fit max-w-full" : "w-full",
        full && "flex items-center justify-center rounded-none border-0",
        !visible && "cursor-none",
      )}
    >
      <video
        ref={el}
        src={url}
        playsInline
        loop={vertical}
        preload={vertical ? "auto" : "metadata"}
        onLoadedMetadata={seekToStart}
        onPointerUp={tapVideo}
        className={cn(
          "block",
          full ? "h-full w-full object-contain" : vertical ? "max-h-[70vh] max-w-full" : "aspect-video w-full",
          // Its own size isn't known yet: a reel's usual one, so the page doesn't jump.
          vertical && !full && !duration && "aspect-[9/16] w-80",
        )}
      />
      {waiting && (
        <div role="status" aria-label="Видео загружается" className="pointer-events-none absolute inset-0 flex items-center justify-center text-white/80">
          <LoaderCircle className="size-10 animate-spin" />
        </div>
      )}
      {paused && !waiting && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="flex size-16 items-center justify-center rounded-full bg-black/50 text-white">
            <Play className="ml-1 size-8 fill-current" />
          </div>
        </div>
      )}
      <div
        className={cn(
          // Only the timeline and the buttons take taps; the shade above them passes them to the picture.
          "pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent px-3 pb-2 pt-10 text-white transition-opacity duration-200",
          visible ? "opacity-100 [&>*]:pointer-events-auto" : "opacity-0",
        )}
      >
        {speeds && (
          <div className="mb-1 flex flex-wrap justify-center gap-1" role="group" aria-label="Скорость">
            {SPEEDS.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={s === rate}
                onClick={() => {
                  setRate(s);
                  setSpeeds(false);
                  poke();
                }}
                className={cn(
                  "h-8 min-w-11 rounded-lg px-1.5 text-xs font-semibold tabular-nums outline-none transition-colors focus-visible:ring-2 focus-visible:ring-white/70",
                  s === rate ? "bg-accent text-on-accent" : "bg-white/15 hover:bg-white/25",
                )}
              >
                {s}×
              </button>
            ))}
          </div>
        )}
        <div
          ref={track}
          onPointerDown={trackDown}
          onPointerMove={trackMove}
          onPointerUp={trackUp}
          onPointerCancel={trackUp}
          className="relative h-8 cursor-pointer touch-none"
        >
          <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 overflow-hidden rounded-full bg-white/25">
            <div className="absolute inset-y-0 left-0 bg-white/80" style={{ width: pct(now) }} />
            {range && <div className="absolute inset-y-0 bg-accent/60" style={{ left: pct(range.a), width: `calc(${pct(range.b)} - ${pct(range.a)})` }} />}
          </div>
          <div className="pointer-events-none absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow" style={{ left: pct(now) }} />
          {line("a")}
          {line("b")}
        </div>
        <div className="flex flex-wrap items-center gap-0.5">
          <Ctl label={paused ? (on ? "Играть луп с начала" : "Играть") : "Пауза"} onClick={toggle}>
            {paused ? <Play className="fill-current" /> : <Pause className="fill-current" />}
          </Ctl>
          <span className="px-1 text-xs tabular-nums text-white/90">
            {clock(now)} / {clock(duration)}
          </span>
          {range && (
            // On a phone the lines show the loop; its times would push the buttons to a second row.
            <span className="hidden rounded-md bg-accent/40 px-1.5 py-0.5 text-xs tabular-nums sm:inline">
              {tenths(range.a)}–{tenths(range.b)}
            </span>
          )}
          <div className="flex-1" />
          {range && (
            <>
              <Ctl label="Начало лупа — здесь" onClick={here("a")}>
                <ArrowLeftToLine />
              </Ctl>
              <Ctl label="Конец лупа — здесь" onClick={here("b")}>
                <ArrowRightToLine />
              </Ctl>
            </>
          )}
          <Ctl label={`Скорость: ${rate}×`} active={rate !== 1 || speeds} wide onClick={() => setSpeeds((s) => !s)}>
            <span className="text-xs font-semibold tabular-nums">{rate}×</span>
          </Ctl>
          <Ctl label={on ? "Выключить луп" : "Луп: повторять кусок"} active={on} onClick={toggleLoop} disabled={!duration}>
            <Repeat />
          </Ctl>
          {/* On a phone the volume is its own buttons; without this one the row fits one line with a loop on. */}
          <Ctl label={muted ? "Включить звук" : "Выключить звук"} className="max-sm:hidden" onClick={() => el.current && (el.current.muted = !el.current.muted)}>
            {muted ? <VolumeX /> : <Volume2 />}
          </Ctl>
          <Ctl label={full ? "Выйти из полноэкранного" : "На весь экран"} onClick={fullscreen}>
            {full ? <Minimize /> : <Maximize />}
          </Ctl>
        </div>
      </div>
    </div>
  );
}

function Ctl({
  label,
  onClick,
  active,
  disabled,
  wide,
  className,
  children,
}: {
  className?: string;
  label: string;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  /** Text, not an icon: as wide as it needs */
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-xl outline-none transition-colors hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-white/70 disabled:opacity-40 [&_svg]:size-5",
        wide && "h-9 w-auto min-w-9 px-1.5",
        active && "bg-white/15 text-accent",
        className,
      )}
    >
      {children}
    </button>
  );
}
