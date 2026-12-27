import { Injectable } from "@nestjs/common";
import { SqliteProvider } from "../sqlite.provider";

export interface SleepRecord {
  serverId: string;
  enabled: boolean;
  idleMinutes: number;
  whitelistOnly: boolean;
  message: string;
  note: string;
  sleeping: boolean;
  /** Status ping answer taken before the server went to sleep, JSON */
  lastStatus: string | null;
  lastStartMs: number | null;
}

type Row = Omit<SleepRecord, "enabled" | "whitelistOnly" | "sleeping"> & {
  enabled: number;
  whitelistOnly: number;
  sleeping: number;
};

const fromRow = (row: Row): SleepRecord => ({
  ...row,
  enabled: !!row.enabled,
  whitelistOnly: !!row.whitelistOnly,
  sleeping: !!row.sleeping,
});

@Injectable()
export class ServerSleepRepository {
  constructor(private readonly sqlite: SqliteProvider) {}

  find(serverId: string): SleepRecord | null {
    const row = this.sqlite.connection
      .query("SELECT * FROM server_sleep WHERE serverId = ?")
      .get(serverId) as Row | null;
    return row ? fromRow(row) : null;
  }

  findEnabled(): SleepRecord[] {
    const rows = this.sqlite.connection
      .query("SELECT * FROM server_sleep WHERE enabled = 1")
      .all() as Row[];
    return rows.map(fromRow);
  }

  save(record: SleepRecord): void {
    this.sqlite.connection
      .query(
        `INSERT OR REPLACE INTO server_sleep
         (serverId, enabled, idleMinutes, whitelistOnly, message, note, sleeping, lastStatus, lastStartMs)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        record.serverId,
        record.enabled ? 1 : 0,
        record.idleMinutes,
        record.whitelistOnly ? 1 : 0,
        record.message,
        record.note,
        record.sleeping ? 1 : 0,
        record.lastStatus,
        record.lastStartMs,
      );
  }

  /** Change a few fields of an existing record */
  patch(serverId: string, changes: Partial<SleepRecord>): void {
    const current = this.find(serverId);
    if (current) this.save({ ...current, ...changes });
  }
}
