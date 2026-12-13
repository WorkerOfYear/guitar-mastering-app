# Звук из YouTube и Instagram — свой сервер

> Обычно сервис поднимается не сам по себе, а вместе с API в [`server/production`](../production/README.md)
> (и на стенде — в [`server/dev-stand`](../dev-stand/README.md)): там ему не нужны ни туннель, ни HTTPS, ни порт `8787`,
> а ключ берётся из `audio.env` (`AUDIO_KEY`). Ниже — как запустить его отдельно.

Vercel и другие облака YouTube не пускает («Sign in to confirm you're not a bot»), поэтому звук из видео
скачивает отдельный маленький сервис на своём сервере. К нему ходит API приложения.

- `GET /audio?id=<id видео YouTube>` или `GET /audio?ig=<код поста/рилса Instagram>` с заголовком
  `Authorization: Bearer <KEY>` → аудио (m4a, если есть).
- `GET /video?ig=<код поста Instagram>` → само видео (mp4, H.264 — его играет iPhone). Приложение показывает его в своём плеере
  вместо встраивания Instagram (там аккаунт, лайки, и на iPhone оно часто не запускается).
- `GET /video?id=<id видео YouTube>` → видео до 720p (H.264 + AAC, склеивает ffmpeg); тяжелее 650 кбит/с (`HEAVY_KBPS`, 0 — не трогать) сжимается
  до 540p и примерно 550 кбит/с, чтобы шло без остановок на медленной сети. API хранит его у элемента и отдаёт
  приложению кусками, с перемоткой; пока видео не скачано, приложение показывает плеер YouTube.
- Принимает только id видео — сервер нельзя заставить качать произвольные ссылки.
- Без ключа отвечает 401. Одновременно — не больше двух скачиваний. Звук и рилсы — не длиннее 30 минут и 60 МБ,
  видео YouTube — 30 минут (`MAX_VIDEO_MINUTES`) и 400 МБ (`MAX_VIDEO_MB`): больше — ответ 413 с причиной, приложение
  предупреждает и играет такое видео через плеер YouTube.
- yt-dlp обновляется сам при запуске и раз в сутки (YouTube часто всё меняет).

Приложение открыто по https, поэтому и сервису нужен HTTPS-адрес.

## Установка (один раз)

```bash
git clone https://github.com/WorkerOfYear/guitar-mastering-app.git
cd guitar-mastering-app/server/youtube-audio
echo "KEY=$(openssl rand -hex 24)" > .env
docker compose up -d --build
curl http://127.0.0.1:8787/health          # → ok
```

Сервис слушает только `127.0.0.1:8787`. HTTPS снаружи — один из вариантов:

### А. Tailscale Funnel (порты 80/443 не нужны)

```bash
curl -fsSL https://tailscale.com/install.sh | sh
tailscale up                      # откроет ссылку для входа (Google/GitHub/…)
tailscale funnel --bg 8787        # покажет адрес https://<машина>.<сеть>.ts.net
```

Если funnel попросит включить HTTPS/Funnel для сети — открой ссылку из сообщения и подтверди.

### Б. Caddy, если порты 80 и 443 свободны

```bash
IP=$(curl -s https://api.ipify.org)
echo "DOMAIN=${IP//./-}.sslip.io" >> .env
docker compose --profile caddy up -d --build
```

### В. Свой reverse proxy (nginx и т.п.) с HTTPS — проксируй домен на `127.0.0.1:8787`.

Потом в приложении: **Настройки → Звук из видео** — адрес (`https://…`) и `KEY` из `.env`, «Проверить».
Делается один раз на каждом устройстве (телефон, Telegram, компьютер).

## Instagram

Публичные рилсы обычно качаются и так. Если Instagram отвечает «login required» / «rate-limit» —
дай сервису вход: выгрузи cookies instagram.com из браузера в формате Netscape (расширение
«Get cookies.txt LOCALLY» и т.п.) и положи файл в `server/youtube-audio/data/cookies.txt`. Перезапуск не нужен.
Лучше завести для этого отдельный аккаунт — с основного Instagram может попросить подтверждение входа.

## YouTube: «Sign in to confirm you're not a bot»

С адресов VPS и дата-центров YouTube часто требует вход. Тогда нужны cookies youtube.com — в тот же `cookies.txt`
(в стенде и production это `audio/cookies.txt` в папке данных, например `/srv/guitar-dev/audio/cookies.txt`).
Отдельный Google-аккаунт; выгружать так, чтобы YouTube не сменил их сразу:
окно инкогнито → войти на youtube.com → открыть `https://www.youtube.com/robots.txt` → выгрузить cookies youtube.com
→ закрыть окно, больше в нём не заходить. Если в файле уже есть строки instagram.com — допиши новые строки ниже.

## Обновление и логи

```bash
cd guitar-mastering-app && git pull && cd server/youtube-audio && docker compose up -d --build
docker compose logs -f audio
```
