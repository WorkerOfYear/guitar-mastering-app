// The test stand is reachable through a Cloudflare quick tunnel, whose *.trycloudflare.com address changes every time the
// tunnel restarts. With TUNNEL_METRICS set (cloudflared's metrics server, http://tunnel:2000 in server/dev-stand) main.ts
// asks it for the current address every minute, remembers it as the site's address (siteUrl, reminders) and points the
// bot's webhook and menu button there — so the app always opens from the bot, whatever the address is today.
// With PUBLIC_URL also set on the stand (a fixed address, e.g. Tailscale Funnel) that address wins: the bot is pointed
// there once and the tunnel is no longer followed.
import { KEY_URL } from "./lib.js";
import { kvGet, kvSet } from "./store.js";
import { pointBot } from "./telegram.js";

const KEY_BOT_URL = "guitar:tg_url"; // the address the bot was last pointed at

/** Picks up a new tunnel address. Quiet when there's no tunnel to follow or it isn't up yet. */
export async function followTunnel(): Promise<string | null> {
  if (!process.env.TUNNEL_METRICS) return null; // only the test stand follows; production points the bot via /setup
  const url = process.env.PUBLIC_URL?.replace(/\/$/, "") || (await tunnelUrl());
  if (!url) return null;
  if (kvGet(KEY_URL) !== url) {
    kvSet(KEY_URL, url);
    console.log(`site: ${url}`);
  }
  if (process.env.TELEGRAM_BOT_TOKEN && kvGet(KEY_BOT_URL) !== url) {
    await pointBot(url, url);
    kvSet(KEY_BOT_URL, url);
    console.log("site: the bot now opens", url);
  }
  return url;
}

/** The quick tunnel's current address, from cloudflared's metrics (TUNNEL_METRICS). */
async function tunnelUrl(): Promise<string | null> {
  const metrics = process.env.TUNNEL_METRICS!.replace(/\/$/, "");
  const r = await fetch(`${metrics}/quicktunnel`).catch(() => null);
  const hostname = r?.ok ? ((await r.json().catch(() => ({}))) as { hostname?: string }).hostname : undefined;
  return hostname ? `https://${hostname}` : null;
}
