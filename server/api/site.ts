// Points the Telegram bot at the app's public address, PUBLIC_URL (Tailscale Funnel): Telegram sends updates to its API,
// and the bot's menu button opens the app there. main.ts calls this every minute; the bot is re-pointed only when the
// address changed or a call to Telegram failed, so a new address in .env takes effect on restart without visiting /setup.
import { KEY_URL } from "./lib.js";
import { kvGet, kvSet } from "./store.js";
import { pointBot } from "./telegram.js";

const KEY_BOT_URL = "guitar:tg_url"; // the address the bot was last pointed at

/** Where the app opens, once the bot points there; null without PUBLIC_URL. */
export async function pointBotAtSite(): Promise<string | null> {
  const site = process.env.PUBLIC_URL?.replace(/\/$/, "");
  if (!site) return null;
  if (kvGet(KEY_URL) !== site) {
    kvSet(KEY_URL, site);
    console.log(`site: ${site}`);
  }
  if (process.env.TELEGRAM_BOT_TOKEN && kvGet(KEY_BOT_URL) !== site) {
    await pointBot(site);
    kvSet(KEY_BOT_URL, site);
    console.log("site: the bot now opens", site);
  }
  return site;
}
