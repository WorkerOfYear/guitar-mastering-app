// The owner's helper servers, reached from here so the app never needs their addresses or keys:
//   GET /api/audio?id=<YouTube id> | ?ig=<Instagram code> [&save=<item id>]  → audio from server/youtube-audio
//       (with save it is also stored as that item's recording, so the app doesn't upload it back)
//   GET /api/video?ig=<Instagram code>&save=<item id>                         → the Instagram video as mp4, stored as the
//       item's file "<item id>:ig:<code>" (the app plays it itself: Instagram's embed shows the account, likes and all,
//       and often won't play on iPhones); with &link=1 → { url, updatedAt } instead, to play it while it loads, as below
//   GET /api/video?id=<YouTube id>&save=<item id>                             → { url, updatedAt } of the YouTube video stored
//       as "<item id>:yt:<id>" (mp4 up to 720p), or 202 { pending: true, progress: { phase, percent } | null } while the server downloads it — the first call
//       starts that; a lesson can be hundreds of MB, too big to wait for in one request or to keep on a phone. The url is
//       /api/stream?… (stream below): a link signed for that file, which a <video> plays and seeks in.
//   GET /api/score?type=<pdf|midi|mp3|musicxml>&url=<musescore link>         → a score from server/score-download
// AUDIO_URL / SCORE_URL: where they are (http://audio:8080 and http://score:8080 in the compose files; the defaults are
// their ports when run on their own); AUDIO_KEY / SCORE_KEY: their keys (audio.env and score.env next to .env).
import fs from "node:fs";
import type http from "node:http";
import { Agent } from "undici";
import { checkAuth, checkLink, handle, HttpError, json, signedLink } from "./lib.js";
import { fileInfo, FILE_KEY, saveFile, saveFileStream, storedPath } from "./store.js";

const TIMEOUT = 5 * 60_000;
// A lesson: the helper downloads it (20 minutes at most) and makes it lighter (40) before sending a byte, then we save it.
const LESSON_TIMEOUT = 65 * 60_000;
// fetch() by itself gives up when no answer has begun in 5 minutes; here only the timeouts above count.
const patient = new Agent({ headersTimeout: 0, bodyTimeout: 0 });
// The helpers' failures go out as 503: a proxy in front of the API (Cloudflare, say) may swap a 502 or 504 for its own page, and the app
// would show "Ошибка сервера 502" instead of the helper's message ("these scores are paid" and the like).
const UNAVAILABLE = 503;

async function ask(url: string, key: string, timeout = TIMEOUT) {
  let r: Response;
  try {
    const init = { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(timeout), dispatcher: patient };
    r = await fetch(url, init as unknown as RequestInit);
  } catch {
    throw new HttpError(UNAVAILABLE, "Сервер не отвечает — он запущен?");
  }
  if (!r.ok) {
    const body = await r.text();
    let error = `Ошибка сервера ${r.status}`;
    try {
      error = (JSON.parse(body) as { error?: string }).error ?? error;
    } catch {
      /* not JSON */
    }
    // 401 from the helper means a wrong KEY in our .env, not a signed-out user.
    if (r.status === 401) throw new HttpError(UNAVAILABLE, "Ключ сервера не совпал — проверь audio.env / score.env");
    throw new HttpError(r.status >= 500 ? UNAVAILABLE : r.status, error);
  }
  return r;
}

async function forward(url: string, key: string, expose: string[]) {
  const r = await ask(url, key);
  const headers: Record<string, string> = { "Content-Type": r.headers.get("content-type") || "application/octet-stream", "Cache-Control": "no-store" };
  for (const h of expose) {
    const v = r.headers.get(h);
    if (v) headers[h] = v;
  }
  return { data: new Uint8Array(await r.arrayBuffer()), headers };
}

const base = (env: string | undefined, fallback: string) => (env || fallback).replace(/\/+$/, "");
const audioBase = () => base(process.env.AUDIO_URL, "http://127.0.0.1:8787");

function audioKey() {
  const key = process.env.AUDIO_KEY;
  if (!key) throw new HttpError(503, "Сервер звука не подключён: задай AUDIO_KEY в audio.env");
  return key;
}

export const audio = handle(async (req) => {
  await checkAuth(req);
  const key = audioKey();
  const q = new URL(req.url).searchParams;
  const id = q.get("id");
  const ig = q.get("ig");
  const query = ig ? `ig=${encodeURIComponent(ig)}` : `id=${encodeURIComponent(id ?? "")}`;
  const { data, headers } = await forward(`${audioBase()}/audio?${query}`, key, ["X-Title"]);
  const save = q.get("save");
  if (save && FILE_KEY.test(save)) {
    const type = headers["Content-Type"];
    const ext = type.includes("mp4") ? "m4a" : type.includes("webm") ? "webm" : type.includes("mpeg") ? "mp3" : "audio";
    const title = decodeURIComponent(headers["X-Title"] ?? "") || ig || id || "audio";
    headers["X-Updated"] = String(saveFile(`${save}:audio`, data, type, { name: `${title}.${ext}` }).updatedAt);
  }
  return new Response(data, { headers });
});

// YouTube downloads in progress, and how the last one of each file failed (told once, then the next call tries again).
const lessons = new Map<string, Promise<void>>();
const lessonErrors = new Map<string, string>();
// Videos over the length or size limit: told every time, never tried again (until the API restarts).
const lessonLimits = new Map<string, string>();
// Downloads the helper has finished and is sending over (it no longer counts them in /progress).
const receiving = new Set<string>();

type Progress = { phase: "wait" | "download" | "merge" | "compress" | "send"; percent: number };

/** How far a YouTube download has got, for the app's badge; null when the helper can't say (it is just starting). */
async function lessonProgress(file: string, id: string, key: string): Promise<Progress | null> {
  if (receiving.has(file)) return { phase: "send", percent: 100 };
  try {
    const r = await fetch(`${audioBase()}/progress?id=${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(3000),
    });
    return r.ok ? ((await r.json()) as Progress) : null;
  } catch {
    return null;
  }
}

function startLesson(file: string, id: string, key: string) {
  const job = (async () => {
    const r = await ask(`${audioBase()}/video?id=${encodeURIComponent(id)}`, key, LESSON_TIMEOUT);
    receiving.add(file);
    if (!r.body) throw new HttpError(UNAVAILABLE, "Сервер звука прислал пустой ответ");
    const title = decodeURIComponent(r.headers.get("x-title") ?? "") || id;
    await saveFileStream(file, r.body, r.headers.get("content-type") || "video/mp4", { name: `${title}.mp4` });
  })()
    .catch((e: Error) => {
      if (e instanceof HttpError && e.status === 413) lessonLimits.set(file, e.message);
      else lessonErrors.set(file, e.message);
      console.error(`video ${id}:`, e.message);
    })
    .finally(() => {
      lessons.delete(file);
      receiving.delete(file);
    });
  lessons.set(file, job);
}

export const video = handle(async (req) => {
  await checkAuth(req);
  const key = audioKey();
  const q = new URL(req.url).searchParams;
  const save = q.get("save") ?? "";
  const id = q.get("id");
  if (id !== null) {
    const file = `${save}:yt:${id}`;
    if (!/^[\w-]{11}$/.test(id) || !FILE_KEY.test(file)) throw new HttpError(400, "Нужны id=<id видео YouTube> и save=<id элемента>");
    const info = fileInfo(file);
    if (info) return json({ url: signedLink("/api/stream", file), updatedAt: info.updatedAt });
    const limit = lessonLimits.get(file);
    if (limit) throw new HttpError(413, limit);
    if (!lessons.has(file)) {
      const error = lessonErrors.get(file);
      if (error !== undefined) {
        lessonErrors.delete(file);
        throw new HttpError(UNAVAILABLE, error);
      }
      startLesson(file, id, key);
    }
    return json({ pending: true, progress: await lessonProgress(file, id, key) }, 202);
  }
  const ig = q.get("ig") ?? "";
  const file = `${save}:ig:${ig}`;
  if (!/^[\w-]{5,64}$/.test(ig) || !FILE_KEY.test(file)) throw new HttpError(400, "Нужны ig=<код поста> и save=<id элемента>");
  const link = q.get("link") === "1";
  const answer = (updatedAt: number) => json({ url: signedLink("/api/stream", file), updatedAt });
  const have = link ? fileInfo(file) : null;
  if (have) return answer(have.updatedAt);
  const { data, headers } = await forward(`${audioBase()}/video?ig=${encodeURIComponent(ig)}`, key, []);
  const { updatedAt } = saveFile(file, data, headers["Content-Type"], null);
  if (link) return answer(updatedAt);
  headers["X-Updated"] = String(updatedAt);
  return new Response(data, { headers });
});

// A player asking for "all from here on" gets this much and asks again for the next piece. Given everything in one answer,
// Chrome holds the connection back once it has some 2 MB ahead, and through Tailscale it then barely picks up speed again.
const PIECE = 1024 * 1024;

/**
 * GET|HEAD /api/stream?key=<file>&exp=…&sig=… — a stored YouTube or Instagram video by the link /api/video gave, with Range, so the
 * player starts at once and seeks without loading the whole file. Served by main.ts straight from the disk: the other
 * routes build the whole answer in memory.
 */
export function stream(req: http.IncomingMessage, res: http.ServerResponse, url: URL, cors: Record<string, string>) {
  const q = url.searchParams;
  const key = q.get("key") ?? "";
  const fail = (status: number, error: string) => {
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", ...cors });
    res.end(JSON.stringify({ error }));
  };
  if (!/:(yt|ig):/.test(key) || !checkLink(key, q.get("exp") ?? "", q.get("sig") ?? "")) return fail(403, "Ссылка на видео устарела — открой его заново");
  const info = fileInfo(key);
  const file = storedPath(key);
  if (!info || !file) return fail(404, "Видео нет на сервере");
  const size = fs.statSync(file).size;
  // With the ETag the browser caches the pieces it got, so playing again (or keeping the video) needn't load them twice.
  const etag = `"${info.updatedAt}-${size}"`;
  const headers: Record<string, string> = { "Content-Type": info.mime, "Accept-Ranges": "bytes", ETag: etag, "Cache-Control": "private, max-age=86400", ...cors };
  const ifRange = req.headers["if-range"];
  const range = ifRange && ifRange !== etag ? null : /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ""));
  let start = 0;
  let end = size - 1;
  if (range && (range[1] || range[2])) {
    if (range[1]) {
      start = Number(range[1]);
      end = Math.min(range[2] ? Number(range[2]) : start + PIECE - 1, size - 1);
    } else start = Math.max(0, size - Number(range[2])); // "bytes=-N": the last N bytes
    if (start > end || start >= size) {
      res.writeHead(416, { "Content-Range": `bytes */${size}`, ...cors });
      return res.end();
    }
    res.writeHead(206, { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) });
  } else res.writeHead(200, { ...headers, "Content-Length": String(size) });
  if (req.method === "HEAD") return res.end();
  const body = fs.createReadStream(file, { start, end });
  body.on("error", () => res.destroy());
  res.on("close", () => body.destroy());
  body.pipe(res);
}

export const score = handle(async (req) => {
  await checkAuth(req);
  const key = process.env.SCORE_KEY;
  if (!key) throw new HttpError(503, "Сервер нот MuseScore не подключён: задай SCORE_KEY в score.env");
  const q = new URL(req.url).searchParams;
  const url = `${base(process.env.SCORE_URL, "http://127.0.0.1:8790")}/score?type=${encodeURIComponent(q.get("type") ?? "")}&url=${encodeURIComponent(q.get("url") ?? "")}`;
  const { data, headers } = await forward(url, key, ["X-Name"]);
  return new Response(data, { headers });
});
