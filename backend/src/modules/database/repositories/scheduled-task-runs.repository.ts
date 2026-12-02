import { Injectable } from "@nestjs/common";
import {
  type IRunLog,
  IScheduledTaskRun,
  ScheduledRunStatus,
  ScheduledRunTrigger,
} from "@shared/types/scheduler.types";
import { randomUUID } from "crypto";
import { SqliteProvider } from "../sqlite.provider";

// serverId comes back with the run but is stored only on its task
export type RunCreateInput = Omit<IScheduledTaskRun, "id">;

const SELECT_RUN = `SELECT r.*, t.serverId AS serverId FROM scheduled_task_runs r
  JOIN scheduled_tasks t ON t.id = r.taskId`;

export interface RunsListQuery {
  taskId?: string;
  status?: ScheduledRunStatus;
  limit?: number;
  offset?: number;
}

@Injectable()
export class ScheduledTaskRunsRepository {
  constructor(private readonly sqlite: SqliteProvider) {}

  create(input: RunCreateInput): IScheduledTaskRun {
    const id = randomUUID();
    this.sqlite.connection
      .prepare(
        `INSERT INTO scheduled_task_runs
      (id, taskId, startedAt, finishedAt, durationMs, status, triggeredBy, output, error, log)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        input.taskId,
        input.startedAt,
        input.finishedAt,
        input.durationMs,
        input.status,
        input.triggeredBy,
        input.output,
        input.error,
        input.log ? JSON.stringify(input.log) : null,
      );
    return { id, ...input };
  }

  /** Closes a run that was saved as running, the log is written as it goes */
  update(
    id: string,
    fields: Partial<Pick<IScheduledTaskRun, "finishedAt" | "durationMs" | "status" | "output" | "error" | "log">>,
  ): void {
    const sets: string[] = [];
    const params: (string | number | null)[] = [];
    for (const [key, value] of Object.entries(fields)) {
      if (value === undefined) continue;
      sets.push(`${key} = ?`);
      params.push(key === "log" ? JSON.stringify(value) : (value as string | number | null));
    }
    if (!sets.length) return;
    this.sqlite.connection
      .prepare(`UPDATE scheduled_task_runs SET ${sets.join(", ")} WHERE id = ?`)
      .run(...params, id);
  }

  /** Runs cut short by a panel restart stay running forever otherwise */
  failRunning(error: string): number {
    const result = this.sqlite.connection
      .prepare(
        `UPDATE scheduled_task_runs SET status = '${ScheduledRunStatus.FAILED}', error = ?,
           finishedAt = startedAt, durationMs = 0
         WHERE status = '${ScheduledRunStatus.RUNNING}'`,
      )
      .run(error);
    return Number((result as any).changes ?? 0);
  }

  findById(id: string): IScheduledTaskRun | null {
    const row = this.sqlite.connection
      .query(`${SELECT_RUN} WHERE r.id = ?`)
      .get(id);
    return row ? this.deserialize(row) : null;
  }

  findByTaskId(
    taskId: string,
    opts: { limit?: number; offset?: number } = {},
  ): IScheduledTaskRun[] {
    const limit = Math.min(Math.max(opts.limit ?? 50, 1), 500);
    const offset = Math.max(opts.offset ?? 0, 0);
    const rows = this.sqlite.connection
      .query(
        `${SELECT_RUN} WHERE r.taskId = ? ORDER BY r.startedAt DESC LIMIT ? OFFSET ?`,
      )
      .all(taskId, limit, offset);
    return rows.map((r: any) => this.deserialize(r));
  }

  findByServerId(
    serverId: string,
    query: RunsListQuery = {},
  ): IScheduledTaskRun[] {
    const limit = Math.min(Math.max(query.limit ?? 50, 1), 500);
    const offset = Math.max(query.offset ?? 0, 0);

    const where: string[] = ["t.serverId = ?"];
    const params: any[] = [serverId];

    if (query.taskId) {
      where.push("r.taskId = ?");
      params.push(query.taskId);
    }

    if (query.status) {
      where.push("r.status = ?");
      params.push(query.status);
    }

    const sql = `${SELECT_RUN} WHERE ${where.join(" AND ")} ORDER BY r.startedAt DESC LIMIT ? OFFSET ?`;
    params.push(limit, offset);

    const rows = this.sqlite.connection.query(sql).all(...params);
    return rows.map((r: any) => this.deserialize(r));
  }

  countByServerId(serverId: string, query: RunsListQuery = {}): number {
    const where: string[] = ["t.serverId = ?"];
    const params: any[] = [serverId];
    if (query.taskId) {
      where.push("r.taskId = ?");
      params.push(query.taskId);
    }
    if (query.status) {
      where.push("r.status = ?");
      params.push(query.status);
    }
    const row = this.sqlite.connection
      .query(
        `SELECT COUNT(*) as c FROM scheduled_task_runs r JOIN scheduled_tasks t ON t.id = r.taskId WHERE ${where.join(" AND ")}`,
      )
      .get(...params) as any;
    return Number(row?.c ?? 0);
  }

  // Keep only the most recent keep runs for the given task; delete the rest
  pruneOlderThan(taskId: string, keep: number): number {
    const result = this.sqlite.connection
      .prepare(
        `DELETE FROM scheduled_task_runs
                WHERE taskId = ?
                  AND id NOT IN (
                    SELECT id FROM scheduled_task_runs
                    WHERE taskId = ?
                    ORDER BY startedAt DESC
                    LIMIT ?
                  )`,
      )
      .run(taskId, taskId, keep);
    return Number((result as any).changes ?? 0);
  }

  private deserialize(row: any): IScheduledTaskRun {
    return {
      id: String(row.id),
      taskId: String(row.taskId),
      serverId: String(row.serverId),
      startedAt: Number(row.startedAt),
      finishedAt:
        row.finishedAt !== null && row.finishedAt !== undefined
          ? Number(row.finishedAt)
          : null,
      durationMs:
        row.durationMs !== null && row.durationMs !== undefined
          ? Number(row.durationMs)
          : null,
      status: String(row.status) as ScheduledRunStatus,
      triggeredBy: String(row.triggeredBy) as ScheduledRunTrigger,
      output: row.output ?? null,
      error: row.error ?? null,
      log: parseLog(row.log),
    };
  }
}

function parseLog(raw: unknown): IRunLog | null {
  if (typeof raw !== "string" || !raw) return null;
  try {
    return JSON.parse(raw) as IRunLog;
  } catch {
    return null;
  }
}
