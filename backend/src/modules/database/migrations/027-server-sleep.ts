import type { Database } from "bun:sqlite";

// Sleep mode settings and state per server
export function serverSleep(db: Database): void {
  db.run(`CREATE TABLE IF NOT EXISTS server_sleep (
    serverId TEXT PRIMARY KEY REFERENCES servers(id) ON DELETE CASCADE,
    enabled INTEGER NOT NULL DEFAULT 0,
    idleMinutes INTEGER NOT NULL,
    whitelistOnly INTEGER NOT NULL DEFAULT 0,
    message TEXT NOT NULL,
    note TEXT NOT NULL,
    sleeping INTEGER NOT NULL DEFAULT 0,
    lastStatus TEXT,
    lastStartMs INTEGER
  )`);
}
