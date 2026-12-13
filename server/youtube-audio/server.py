"""
Video audio for the guitar app: GET /audio?id=<YouTube video id> or /audio?ig=<Instagram shortcode>
with "Authorization: Bearer <KEY>" returns the video's audio (m4a when the site has it). GET /video?ig=<shortcode> or
/video?id=<YouTube id> returns the video as mp4 (H.264 + AAC, which iPhones play; YouTube at most 720p), so the app shows
it in its own player; a YouTube video too heavy for a slow connection is made lighter first. Only ids are accepted, so the server can't be used to fetch arbitrary URLs. Personal use: one key,
two downloads at a time.
"""

import json
import os
import re
import shutil
import subprocess
import tempfile
import threading
import time
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

# AUDIO_KEY: the name in the shared .env of server/production and server/dev-stand; KEY: running on its own.
KEY = os.environ.get("AUDIO_KEY") or os.environ.get("KEY", "")
PORT = int(os.environ.get("PORT", "8080"))
MAX_MINUTES = int(os.environ.get("MAX_MINUTES", "30"))
# YouTube videos are lessons: allowed longer and bigger than audio or reels.
MAX_VIDEO_MINUTES = int(os.environ.get("MAX_VIDEO_MINUTES", "30"))
MAX_VIDEO_MB = int(os.environ.get("MAX_VIDEO_MB", "400"))
# A lesson above this many kbit/s (picture and sound) is re-encoded to about 550, so it plays without stops at 70 KB/s. 0: never.
HEAVY_KBPS = int(os.environ.get("HEAVY_KBPS", "650"))
YTDLP = os.environ.get("YTDLP", "yt-dlp")
VIDEO_ID = re.compile(r"^[\w-]{11}$")
INSTAGRAM_ID = re.compile(r"^[\w-]{5,64}$")
# Instagram, and YouTube on a server's IP ("Sign in to confirm you're not a bot"), want a signed-in session: a cookies.txt
# exported from the browser (instagram.com and/or youtube.com, Netscape format) can be mounted here.
COOKIES = os.environ.get("COOKIES", "/data/cookies.txt")
slots = threading.BoundedSemaphore(2)
# YouTube videos being downloaded, by id: {"phase": wait | download | merge | compress | send, "percent": 0-100}. GET /progress reads it.
progress = {}
progress_lock = threading.Lock()


def set_progress(video, phase, percent=None, restart=False):
    with progress_lock:
        if phase is None:
            progress.pop(video, None)
            return
        last = 0 if restart else progress.get(video, {}).get("percent", 0)
        # Never back: the sound, after the picture, starts its own count.
        progress[video] = {"phase": phase, "percent": max(last, percent) if percent is not None else last}

TYPES = {"m4a": "audio/mp4", "webm": "audio/webm", "mp3": "audio/mpeg", "opus": "audio/ogg", "mp4": "video/mp4"}
# Audio only. Instagram video: its progressive mp4 (H.264; its separate DASH streams are VP9). YouTube video: H.264 picture
# up to 720p plus m4a sound, merged into one mp4 by ffmpeg (YouTube has no single-file mp4 above 360p).
AUDIO_FORMAT = "bestaudio[ext=m4a]/bestaudio"
IG_VIDEO_FORMAT = "b[ext=mp4]/b"
YT_VIDEO_FORMAT = "bv*[vcodec^=avc1][height<=720]+ba[ext=m4a]/b[ext=mp4][height<=720]/b[height<=720]"


def update_forever():
    """YouTube changes often; yt-dlp keeps up. Update at start and then daily."""
    while True:
        subprocess.run([YTDLP, "-U"], capture_output=True)
        time.sleep(24 * 3600)


def over_limit(url):
    """Why a YouTube video is too long or too big to download (None when it fits, or when YouTube didn't say)."""
    cookies = ["--cookies", COOKIES] if os.path.isfile(COOKIES) else []
    try:
        r = subprocess.run(
            [YTDLP, "--no-playlist", "--quiet", "--no-warnings", "--skip-download", "-f", YT_VIDEO_FORMAT,
             "--print", "%(duration|0)s %(filesize,filesize_approx|0)s", *cookies, url],
            capture_output=True, text=True, timeout=120,
        )
        duration, size = (float(x) for x in r.stdout.split()[:2])
    except (subprocess.TimeoutExpired, ValueError):
        return None
    if duration > MAX_VIDEO_MINUTES * 60:
        return f"Видео длиннее {MAX_VIDEO_MINUTES} минут (в этом {round(duration / 60)} мин)"
    if size > MAX_VIDEO_MB * 1024 * 1024:
        return f"Видео больше {MAX_VIDEO_MB} МБ (в этом около {round(size / 1024 / 1024)} МБ)"
    return None


# yt-dlp's progress lines (for lessons): "P <format> <bytes done> <bytes in all>", "M" when ffmpeg merges.
PROGRESS_ARGS = [
    "--progress", "--newline",
    "--progress-template", "download:P %(info.format_id)s %(progress.downloaded_bytes|0)s %(progress.total_bytes,progress.total_bytes_estimate|0)s",
    "--progress-template", "postprocess:M",
]


def run_lesson(args, video, timeout):
    """Runs yt-dlp for a lesson, reading its progress into `progress` as it goes; returns what subprocess.run would."""
    with tempfile.TemporaryFile("w+") as err:
        proc = subprocess.Popen(args, stdout=subprocess.PIPE, stderr=err, text=True)
        timer = threading.Timer(timeout, proc.kill)
        timer.start()
        formats, out = [], []
        try:
            for line in proc.stdout:
                part = line.split()
                if part[:1] == ["P"] and len(part) == 4:
                    fmt, done, total = part[1], float(part[2]), float(part[3])
                    if fmt not in formats:
                        formats.append(fmt)
                    share = done / total if total > 0 else 0
                    # The picture comes first and is most of it: 90 for it, 10 for the sound after it.
                    percent = 90 * share if formats.index(fmt) == 0 else 90 + 10 * share
                    set_progress(video, "download", min(99, round(percent)))
                elif part[:1] == ["M"]:
                    set_progress(video, "merge", 99)
                elif line.strip():
                    out.append(line)
            proc.wait()
        finally:
            killed = not timer.is_alive()
            timer.cancel()
        if killed and proc.returncode != 0:
            raise subprocess.TimeoutExpired(args, timeout)
        err.seek(0)
        return subprocess.CompletedProcess(args, proc.returncode, "".join(out), err.read())


def download(url, folder, fmt=AUDIO_FORMAT, lesson=False, video=None):
    """lesson: a YouTube video, merged into one mp4 (index first, so it plays while loading), with longer limits."""
    cookies = ["--cookies", COOKIES] if os.path.isfile(COOKIES) else []
    minutes, size, timeout = (MAX_VIDEO_MINUTES, f"{MAX_VIDEO_MB}M", 1200) if lesson else (MAX_MINUTES, "60M", 240)
    merge = ["--merge-output-format", "mp4", "--postprocessor-args", "Merger+ffmpeg:-movflags +faststart"] if lesson else []
    args = [
        YTDLP, "--no-playlist", "--quiet", "--no-warnings",
        "--retries", "5", "--fragment-retries", "5", "--extractor-retries", "3",
        "-f", fmt,
        *merge,
        "--match-filter", f"duration <=? {minutes * 60}",  # "?": Instagram often gives no duration
        "--max-filesize", size,
        "--print", "after_move:%(title)s",
        "-o", os.path.join(folder, "media.%(ext)s"),
        *cookies,
        url,
    ]
    if lesson and video:
        return run_lesson([*args[:1], *PROGRESS_ARGS, *args[1:]], video, timeout)
    return subprocess.run(args, capture_output=True, text=True, timeout=timeout)


# The short side at most 540, 50-60 frames a second halved; a key frame every 60 frames, so a loop jumps back fast.
LIGHT_FILTER = (
    "fps='if(gt(source_fps,31),source_fps/2,source_fps)',"
    "scale=w='if(gt(iw,ih),-2,min(540,trunc(iw/2)*2))':h='if(gt(iw,ih),min(540,trunc(ih/2)*2),-2)'"
)


def lighten(path, report=lambda percent: None):
    """Re-encodes a heavy video next to itself (the sound is copied); returns the lighter file, or `path` if there is no need or it failed."""
    try:
        probe = subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f"file:{path}"],
            capture_output=True, text=True, timeout=60,
        )
        duration = float(probe.stdout)
        size = os.path.getsize(path)
        if not HEAVY_KBPS or size * 8 / duration / 1000 <= HEAVY_KBPS:
            return path
        light = f"{path}.light.mp4"
        proc = subprocess.Popen(
            ["nice", "-n", "10", "ffmpeg", "-nostdin", "-v", "error", "-y", "-progress", "pipe:1", "-i", f"file:{path}",
             "-map", "0:v:0", "-map", "0:a:0?", "-vf", LIGHT_FILTER, "-c:v", "libx264", "-preset", "medium", "-crf", "28",
             "-maxrate", "450k", "-bufsize", "1800k", "-g", "60", "-pix_fmt", "yuv420p", "-c:a", "copy",
             "-movflags", "+faststart", f"file:{light}"],
            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True,
        )
        timer = threading.Timer(40 * 60, proc.kill)
        timer.start()
        try:
            for line in proc.stdout:
                if line.startswith("out_time_us=") and line[12:].strip().isdigit():
                    report(min(99, round(int(line[12:]) / 1e4 / duration)))
            proc.wait()
        finally:
            timer.cancel()
        if proc.returncode == 0 and 0 < os.path.getsize(light) < size:
            return light
    except (OSError, ValueError, ZeroDivisionError, subprocess.SubprocessError) as e:
        print(f"lighten: {e}", flush=True)
    return path


class Handler(BaseHTTPRequestHandler):
    def cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Authorization")
        self.send_header("Access-Control-Expose-Headers", "X-Title")

    def fail(self, code, message):
        body = json.dumps({"error": message}, ensure_ascii=False).encode()
        self.send_response(code)
        self.cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self.cors()
        self.send_header("Access-Control-Allow-Methods", "GET")
        self.send_header("Access-Control-Max-Age", "86400")
        self.end_headers()

    def do_GET(self):
        url = urllib.parse.urlparse(self.path)
        if url.path == "/health":
            self.send_response(200)
            self.cors()
            self.send_header("Content-Type", "text/plain")
            self.end_headers()
            return self.wfile.write(b"ok")
        if url.path not in ("/audio", "/video", "/progress"):
            return self.fail(404, "Нет такого адреса")
        want_video = url.path == "/video"
        if not KEY or self.headers.get("Authorization", "") != f"Bearer {KEY}":
            return self.fail(401, "Неверный ключ")
        query = urllib.parse.parse_qs(url.query)
        if url.path == "/progress":
            # How far the download of /video?id=<id> has got: {"phase", "percent"}; 404 when none is going on.
            with progress_lock:
                state = progress.get(query.get("id", [""])[0])
            if not state:
                return self.fail(404, "Это видео сейчас не скачивается")
            body = json.dumps(state).encode()
            self.send_response(200)
            self.cors()
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            return self.wfile.write(body)
        video = query.get("id", [""])[0]
        post = query.get("ig", [""])[0]
        lesson = want_video and bool(VIDEO_ID.match(video))
        if VIDEO_ID.match(video):
            source = f"https://www.youtube.com/watch?v={video}"
        elif INSTAGRAM_ID.match(post):
            video, source = post, f"https://www.instagram.com/reel/{post}/"
        else:
            return self.fail(400, "Нужен id видео YouTube или Instagram")
        if lesson:
            set_progress(video, "wait", 0)
        if not slots.acquire(timeout=60):
            if lesson:
                set_progress(video, None)
            return self.fail(503, "Сервер занят, попробуй через минуту")
        tmp = tempfile.mkdtemp()
        try:
            # A lesson over the limits isn't downloaded at all: 413, which the API remembers and the app shows.
            limit = over_limit(source) if lesson else None
            if limit:
                return self.fail(413, limit)
            r = None
            for attempt in range(2):  # the site sometimes refuses once; a second run usually goes through
                shutil.rmtree(tmp, ignore_errors=True)
                os.makedirs(tmp, exist_ok=True)
                fmt = (YT_VIDEO_FORMAT if lesson else IG_VIDEO_FORMAT) if want_video else AUDIO_FORMAT
                r = download(source, tmp, fmt, lesson, video if lesson else None)
                if r.returncode == 0 and os.listdir(tmp):
                    break
                time.sleep(2)
            files = os.listdir(tmp)
            if r.returncode != 0 or not files:
                if lesson and not r.stderr.strip():
                    # Turned down by --match-filter / --max-filesize, which say nothing.
                    return self.fail(413, f"Видео длиннее {MAX_VIDEO_MINUTES} минут или больше {MAX_VIDEO_MB} МБ")
                reason = (r.stderr.strip().splitlines() or ["видео длиннее лимита или недоступно"])[-1]
                return self.fail(502, f"Не удалось скачать: {reason}")
            path = os.path.join(tmp, files[0])
            ext = files[0].rsplit(".", 1)[-1]
            if lesson:
                path = lighten(path, lambda percent: set_progress(video, "compress", percent, restart=True))
            size = os.path.getsize(path)
            if lesson:
                set_progress(video, "send", 100)
            self.send_response(200)
            self.cors()
            self.send_header("Content-Type", TYPES.get(ext, "application/octet-stream"))
            self.send_header("Content-Length", str(size))
            self.send_header("X-Title", urllib.parse.quote(r.stdout.strip() or video))
            self.end_headers()
            with open(path, "rb") as f:
                shutil.copyfileobj(f, self.wfile)
        except subprocess.TimeoutExpired:
            self.fail(504, "Скачивание заняло слишком долго")
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
            slots.release()
            if lesson:
                set_progress(video, None)

    def log_message(self, fmt, *args):
        print(f"{self.address_string()} {fmt % args}", flush=True)


if __name__ == "__main__":
    if not KEY:
        raise SystemExit("Задай KEY — без ключа сервер не запустится")
    threading.Thread(target=update_forever, daemon=True).start()
    print(f"listening on :{PORT}", flush=True)
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
