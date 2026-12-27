import { promises as fs } from "fs";
import { join } from "path";
import { stripVTControlCharacters } from "util";

export type PanelLogLevel = "info" | "warn" | "error";

const FILE = "kubek.log";
const MAX_BYTES = 5 * 1024 * 1024;
const KEPT_FILES = 3;
// Telegram errors carry the bot token in their URL
const BOT_TOKEN = /bot\d+:[\w-]+/g;

/**
 * The panel's own log on disk, size rotated. Writes go one after another and
 * nothing is written until open(), so tests and scripts leave no files
 */
export class PanelLog {
  private path: string | null = null;
  private size = 0;
  private queue: Promise<void> = Promise.resolve();

  constructor(private readonly maxBytes = MAX_BYTES) {}

  async open(dir: string): Promise<void> {
    await fs.mkdir(dir, { recursive: true });
    const path = join(dir, FILE);
    this.size = await fs.stat(path).then(
      (stat) => stat.size,
      () => 0,
    );
    this.path = path;
  }

  write(level: PanelLogLevel, message: string): Promise<void> {
    if (!this.path) return this.queue;
    const clean = stripVTControlCharacters(message).replace(
      BOT_TOKEN,
      "bot***",
    );
    const line = `${new Date().toISOString()} ${level.toUpperCase()} ${clean}\n`;
    // A full disk must not take the panel down with it
    this.queue = this.queue.then(() => this.append(line)).catch(() => {});
    return this.queue;
  }

  private async append(line: string): Promise<void> {
    const path = this.path!;
    const bytes = Buffer.byteLength(line);
    if (this.size > 0 && this.size + bytes > this.maxBytes) {
      for (let i = KEPT_FILES - 1; i > 0; i--) {
        const from = i === 1 ? path : `${path}.${i - 1}`;
        await fs.rename(from, `${path}.${i}`).catch(() => {});
      }
      this.size = 0;
    }
    await fs.appendFile(path, line);
    this.size += bytes;
  }
}

export const panelLog = new PanelLog();
