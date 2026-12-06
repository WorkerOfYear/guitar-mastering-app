// Points the Telegram bot at the app's public address: Telegram sends updates to PUBLIC_URL (the API — on the test stand
// its Tailscale Funnel address) and the bot's menu button opens the app at SITE_URL (production: the site on Vercel; on
// the stand the app and the API share one address, so SITE_URL is left out). main.ts calls this every minute; the bot is
// re-pointed only when an address changed or a call to Telegram failed, so a new address in .env takes effect on restart
// without visiting /setup.
import { KEY_URL } from "./lib.js";
import { kvGet, kvSet } from "./store.js";
import { pointBot } from "./telegram.js";

const KEY_BOT_URL = "guitar:tg_url"; // the addresses the bot was last pointed at

/** Where the app opens, once the bot points there; null without PUBLIC_URL. */
export async function pointBotAtSite(): Promise<string | null> {
  const api = process.env.PUBLIC_URL?.replace(/\/$/, "");
  if (!api) return null;
  const site = process.env.SITE_URL?.replace(/\/$/, "") || api;
  if (kvGet(KEY_URL) !== site) {
    kvSet(KEY_URL, site);
    console.log(`site: ${site}`);
  }
  const pointed = `${site} ${api}`;
  if (process.env.TELEGRAM_BOT_TOKEN && kvGet(KEY_BOT_URL) !== pointed) {
    await pointBot(site, api);
    kvSet(KEY_BOT_URL, pointed);
    console.log("site: the bot now opens", site);
  }
  return site;
}
