import { getErrorMessage } from "@/core/utils/error";
import { ConfigService } from "@/modules/config/config.service";
import { Injectable } from "@nestjs/common";
import type { FetchFn } from "../webhook-client";

const TIMEOUT_MS = 10_000;
const DISCORD_HOSTS = ["discord.com", "discordapp.com", "ptb.discord.com", "canary.discord.com"];

/** Messages to Telegram chats and Discord webhooks */
@Injectable()
export class MessengerClient {
  /** Swappable for tests */
  fetchImpl: FetchFn = (url, init) => fetch(url, init);

  constructor(private readonly config: ConfigService) {}

  /** Plain text, player chat in a variable can't inject markup */
  async telegram(chatId: string, text: string, botToken?: string): Promise<string> {
    const token = botToken?.trim() || this.panelBotToken();
    if (!token) throw new Error("Telegram bot is not configured, set a bot token in the step or in the panel settings");
    const res = await this.post(`https://api.telegram.org/bot${token}/sendMessage`, {
      chat_id: chatId,
      text,
      disable_web_page_preview: true,
    });
    const data = (await res.json().catch(() => null)) as { ok?: boolean; description?: string } | null;
    if (!res.ok || !data?.ok) {
      throw new Error(`Telegram: ${data?.description ?? `HTTP ${res.status}`}`);
    }
    return `sent to Telegram chat ${chatId}`;
  }

  /** Mentions are off, a variable must not ping @everyone */
  async discord(webhookUrl: string, text: string, username?: string): Promise<string> {
    const host = new URL(webhookUrl).hostname;
    if (!DISCORD_HOSTS.includes(host) || !new URL(webhookUrl).pathname.startsWith("/api/webhooks/")) {
      throw new Error("Not a Discord webhook URL");
    }
    const res = await this.post(webhookUrl, {
      content: text.slice(0, 2000),
      username: username?.trim() || undefined,
      allowed_mentions: { parse: [] },
    });
    if (!res.ok) throw new Error(`Discord: HTTP ${res.status} ${await preview(res)}`);
    return "sent to Discord";
  }

  private panelBotToken(): string | null {
    const bot = this.config.get("telegramBot");
    return bot?.enabled && bot.token ? bot.token : null;
  }

  // Network errors may quote the URL, the Telegram token is part of it
  private async post(url: string, body: unknown, headers: Record<string, string> = {}): Promise<Response> {
    try {
      return await this.fetchImpl(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (e: unknown) {
      const host = new URL(url).host;
      throw new Error(`${host}: ${getErrorMessage(e).split(url).join(host)}`);
    }
  }
}

async function preview(res: Response): Promise<string> {
  const text = await res.text().catch(() => "");
  return text.slice(0, 200);
}
