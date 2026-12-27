import { Injectable } from "@nestjs/common";
import { SqliteProvider } from "../sqlite.provider";

export interface SshKeyRecord {
  userId: string;
  publicKey: string;
  createdAt: number;
}

@Injectable()
export class SshKeysRepository {
  constructor(private readonly sqlite: SqliteProvider) {}

  findByUserId(userId: string): SshKeyRecord | null {
    return this.sqlite.connection
      .query(
        "SELECT userId, publicKey, createdAt FROM user_ssh_keys WHERE userId = ?",
      )
      .get(userId) as SshKeyRecord | null;
  }

  set(record: SshKeyRecord): void {
    this.sqlite.connection
      .prepare(
        "INSERT OR REPLACE INTO user_ssh_keys (userId, publicKey, createdAt) VALUES (?, ?, ?)",
      )
      .run(record.userId, record.publicKey, record.createdAt);
  }

  delete(userId: string): void {
    this.sqlite.connection
      .prepare("DELETE FROM user_ssh_keys WHERE userId = ?")
      .run(userId);
  }
}
