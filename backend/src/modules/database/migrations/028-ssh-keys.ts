import type { Database } from "bun:sqlite";

// Public half of the SFTP key, the private one is never stored
export function sshKeys(db: Database): void {
  db.run(`CREATE TABLE IF NOT EXISTS user_ssh_keys (
    userId TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    publicKey TEXT NOT NULL,
    createdAt INTEGER NOT NULL
  )`);
}
