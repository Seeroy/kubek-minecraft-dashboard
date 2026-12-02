import { Injectable } from "@nestjs/common";
import {
  type ConditionSet,
  type IScheduledTask,
  ScheduledRunStatus,
  type SchedulerStep,
  type SchedulerTaskOptions,
  type SchedulerTrigger,
} from "@shared/types/scheduler.types";
import { randomUUID } from "crypto";
import { SqliteProvider } from "../sqlite.provider";

export type ScheduledTaskCreate = Omit<
  IScheduledTask,
  | "id"
  | "createdAt"
  | "updatedAt"
  | "lastRunAt"
  | "lastRunStatus"
  | "lastRunError"
  | "nextRunAt"
>;

export type ScheduledTaskUpdate = Partial<
  Pick<
    IScheduledTask,
    "name" | "enabled" | "timezone" | "triggers" | "conditions" | "steps" | "options"
  >
>;

// Last run is taken from the runs table, it is not stored on the task
const SELECT_TASK = `SELECT t.*,
    r.finishedAt AS lastRunAt, r.status AS lastRunStatus, r.error AS lastRunError
  FROM scheduled_tasks t
  LEFT JOIN scheduled_task_runs r ON r.id = (
    SELECT id FROM scheduled_task_runs
     WHERE taskId = t.id AND status != '${ScheduledRunStatus.RUNNING}'
     ORDER BY startedAt DESC LIMIT 1
  )`;

const EMPTY_CONDITIONS: ConditionSet = { match: "all", items: [] };

function parse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string") return fallback;
  try {
    return (JSON.parse(raw) as T) ?? fallback;
  } catch {
    return fallback;
  }
}

@Injectable()
export class ScheduledTasksRepository {
  constructor(private readonly sqlite: SqliteProvider) {}

  findAll(): IScheduledTask[] {
    const rows = this.sqlite.connection
      .query(`${SELECT_TASK} ORDER BY t.createdAt DESC`)
      .all();
    return rows.map((r: any) => this.deserialize(r));
  }

  findEnabled(): IScheduledTask[] {
    const rows = this.sqlite.connection
      .query(`${SELECT_TASK} WHERE t.enabled = 1`)
      .all();
    return rows.map((r: any) => this.deserialize(r));
  }

  findByServerId(serverId: string): IScheduledTask[] {
    const rows = this.sqlite.connection
      .query(`${SELECT_TASK} WHERE t.serverId = ? ORDER BY t.createdAt DESC`)
      .all(serverId);
    return rows.map((r: any) => this.deserialize(r));
  }

  findById(id: string): IScheduledTask | null {
    const row = this.sqlite.connection
      .query(`${SELECT_TASK} WHERE t.id = ?`)
      .get(id);
    return row ? this.deserialize(row) : null;
  }

  create(task: ScheduledTaskCreate): IScheduledTask {
    const id = randomUUID();
    const now = Date.now();

    this.sqlite.connection
      .prepare(
        `INSERT INTO scheduled_tasks
      (id, serverId, name, enabled, timezone, triggers, conditions, steps,
       options, ownerId, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        task.serverId,
        task.name,
        task.enabled ? 1 : 0,
        task.timezone,
        JSON.stringify(task.triggers),
        JSON.stringify(task.conditions),
        JSON.stringify(task.steps),
        JSON.stringify(task.options),
        task.ownerId,
        now,
        now,
      );

    return this.findById(id)!;
  }

  update(id: string, updates: ScheduledTaskUpdate): IScheduledTask | null {
    const existing = this.findById(id);
    if (!existing) return null;
    const next = { ...existing, ...updates };

    this.sqlite.connection
      .prepare(
        `UPDATE scheduled_tasks SET
      name = ?, enabled = ?, timezone = ?, triggers = ?, conditions = ?,
      steps = ?, options = ?, updatedAt = ?
      WHERE id = ?`,
      )
      .run(
        next.name,
        next.enabled ? 1 : 0,
        next.timezone,
        JSON.stringify(next.triggers),
        JSON.stringify(next.conditions),
        JSON.stringify(next.steps),
        JSON.stringify(next.options),
        Date.now(),
        id,
      );

    return this.findById(id);
  }

  delete(id: string): boolean {
    const existing = this.findById(id);
    if (!existing) return false;
    this.sqlite.connection
      .prepare("DELETE FROM scheduled_tasks WHERE id = ?")
      .run(id);
    return true;
  }

  private deserialize(row: any): IScheduledTask {
    return {
      id: String(row.id),
      serverId: String(row.serverId),
      name: String(row.name),
      enabled: !!row.enabled,
      timezone: row.timezone ?? null,
      triggers: parse<SchedulerTrigger[]>(row.triggers, []),
      conditions: parse<ConditionSet>(row.conditions, EMPTY_CONDITIONS),
      steps: parse<SchedulerStep[]>(row.steps, []),
      options: parse<SchedulerTaskOptions>(row.options, {}),
      ownerId: String(row.ownerId),
      createdAt: Number(row.createdAt),
      updatedAt: Number(row.updatedAt),
      lastRunAt:
        row.lastRunAt !== null && row.lastRunAt !== undefined
          ? Number(row.lastRunAt)
          : null,
      lastRunStatus: (row.lastRunStatus as ScheduledRunStatus) ?? null,
      lastRunError: row.lastRunError ?? null,
    };
  }
}
