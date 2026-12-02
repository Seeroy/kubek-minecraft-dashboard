import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { sqliteProvider } from "@/testing/sqlite";
import { ScheduledTaskRunsRepository } from "../repositories/scheduled-task-runs.repository";
import { ScheduledTasksRepository } from "../repositories/scheduled-tasks.repository";
import { convertLegacyTask, schedulerAutomations } from "./026-scheduler-automations";
import { MIGRATIONS } from "./index";

const anyId = expect.any(String);

describe("convertLegacyTask", () => {
  test("a stop with a countdown and a players check", () => {
    const converted = convertLegacyTask({
      id: "t1",
      mode: "simple",
      schedulePayload: JSON.stringify({ kind: "daily", time: "04:00" }),
      action: "server_stop",
      actionPayload: JSON.stringify({ countdownSec: 60, skipIfPlayersOnline: true }),
    });
    expect(converted).toEqual({
      triggers: [
        {
          id: anyId,
          type: "schedule",
          schedule: { mode: "simple", kind: "daily", time: "04:00" },
        },
      ],
      conditions: {
        match: "all",
        items: [{ type: "metric", metric: "players_online", op: "eq", value: 0 }],
      },
      steps: [
        {
          id: anyId,
          type: "countdown",
          seconds: 60,
          message: "&eServer stops in {time}",
        },
        { id: anyId, type: "power", action: "stop" },
      ],
    });
  });

  test("a custom countdown text is kept", () => {
    const { steps } = convertLegacyTask({
      id: "t1",
      mode: "cron",
      schedulePayload: JSON.stringify({ expression: "0 4 * * *" }),
      action: "server_restart",
      actionPayload: JSON.stringify({ countdownSec: 10, countdownMessage: "bye in {s}" }),
    });
    expect(steps[0]).toMatchObject({ type: "countdown", message: "bye in {s}" });
    expect(steps[1]).toMatchObject({ type: "power", action: "restart" });
  });

  test("a backup name moves from {{date}} to {stamp}", () => {
    const { steps, conditions } = convertLegacyTask({
      id: "t1",
      mode: "cron",
      schedulePayload: JSON.stringify({ expression: "0 4 * * *" }),
      action: "backup_create",
      actionPayload: JSON.stringify({ nameTemplate: "nightly-{{date}}-{{ date }}", description: "d" }),
    });
    expect(steps).toEqual([
      {
        id: anyId,
        type: "backup",
        nameTemplate: "nightly-{stamp}-{stamp}",
        description: "d",
      },
    ]);
    expect(conditions).toEqual({ match: "all", items: [] });
  });

  test("a backup without a name gets the default", () => {
    const { steps } = convertLegacyTask({
      id: "t1",
      mode: "cron",
      schedulePayload: "{}",
      action: "backup_create",
      actionPayload: "{}",
    });
    expect(steps[0]).toMatchObject({ nameTemplate: "auto-{stamp}" });
  });

  test("a webhook keeps its request", () => {
    const { steps, triggers } = convertLegacyTask({
      id: "t1",
      mode: "once",
      schedulePayload: JSON.stringify({ isoDateTime: "2026-12-31T23:59:00.000Z" }),
      action: "http_webhook",
      actionPayload: JSON.stringify({
        url: "https://example.com/hook",
        headers: { Authorization: "Bearer x" },
        body: "{}",
      }),
    });
    expect(steps).toEqual([
      {
        id: anyId,
        type: "webhook",
        url: "https://example.com/hook",
        method: "POST",
        headers: { Authorization: "Bearer x" },
        body: "{}",
      },
    ]);
    expect(triggers[0]).toMatchObject({
      schedule: { mode: "once", isoDateTime: "2026-12-31T23:59:00.000Z" },
    });
  });

  test("a command and broken JSON", () => {
    const { steps } = convertLegacyTask({
      id: "t1",
      mode: "cron",
      schedulePayload: "not json",
      action: "server_command",
      actionPayload: JSON.stringify({ command: "say hi" }),
    });
    expect(steps).toEqual([{ id: anyId, type: "command", command: "say hi" }]);
  });
});

function databaseAt(version: number): Database {
  const db = new Database(":memory:");
  db.run("PRAGMA foreign_keys = OFF");
  for (const m of MIGRATIONS.filter((m) => m.version <= version)) m.up(db, () => {});
  return db;
}

function seed(db: Database): void {
  db.run(`INSERT INTO users (id, username, password) VALUES ('u1', 'kubek', 'x')`);
  db.run(`INSERT INTO servers (id, name, status, restartEnabled, restartAttempts, blueprintId)
    VALUES ('s1', 'Survival', 'stopped', 0, 0, 'com.kubek.paper')`);
  db.run(
    `INSERT INTO scheduled_tasks (id, serverId, name, enabled, mode, timezone, schedulePayload,
      action, actionPayload, ownerId, createdAt, updatedAt)
     VALUES ('t1', 's1', 'Nightly', 1, 'cron', 'Europe/Moscow', ?, 'server_restart', ?, 'u1', 1, 2)`,
    [
      JSON.stringify({ expression: "0 4 * * *" }),
      JSON.stringify({ countdownSec: 30, skipIfPlayersOnline: true }),
    ],
  );
  db.run(`INSERT INTO scheduled_task_runs (id, taskId, startedAt, finishedAt, durationMs,
      status, triggeredBy, output, error)
    VALUES ('r1', 't1', 10, 20, 10, 'success', 'cron', 'restarted', NULL)`);
}

describe("scheduler automations migration", () => {
  test("old tasks and runs move into the new shape", () => {
    const db = databaseAt(25);
    seed(db);
    schedulerAutomations(db);
    db.run("PRAGMA foreign_keys = ON");
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);

    const columns = (db.query("PRAGMA table_info(scheduled_tasks)").all() as { name: string }[])
      .map((c) => c.name);
    expect(columns).not.toContain("mode");
    expect(columns).not.toContain("actionPayload");

    const provider = sqliteProvider(db);
    const task = new ScheduledTasksRepository(provider).findById("t1");
    expect(task).toMatchObject({
      name: "Nightly",
      enabled: true,
      timezone: "Europe/Moscow",
      triggers: [{ type: "schedule", schedule: { mode: "cron", expression: "0 4 * * *" } }],
      conditions: {
        match: "all",
        items: [{ type: "metric", metric: "players_online", op: "eq", value: 0 }],
      },
      steps: [
        { type: "countdown", seconds: 30 },
        { type: "power", action: "restart" },
      ],
      options: {},
      createdAt: 1,
      updatedAt: 2,
      lastRunAt: 20,
      lastRunStatus: "success",
    });

    const runs = new ScheduledTaskRunsRepository(provider);
    expect(runs.findById("r1")).toMatchObject({ output: "restarted", log: null });
  });

  test("runs accept the new statuses and triggers", () => {
    const db = databaseAt(25);
    seed(db);
    schedulerAutomations(db);
    const insert = (id: string, status: string, triggeredBy: string) =>
      db.run(
        `INSERT INTO scheduled_task_runs (id, taskId, startedAt, status, triggeredBy, log)
         VALUES (?, 't1', 1, ?, ?, '{"steps":[]}')`,
        [id, status, triggeredBy],
      );
    expect(() => insert("a", "skipped", "event")).not.toThrow();
    expect(() => insert("b", "success", "task")).not.toThrow();
    expect(() => insert("c", "paused", "cron")).toThrow();
  });

  test("a fresh database ends with an empty scheduler", () => {
    const db = databaseAt(26);
    expect(db.query("SELECT COUNT(*) AS c FROM scheduled_tasks").get()).toEqual({ c: 0 });
    const columns = (db.query("PRAGMA table_info(scheduled_task_runs)").all() as { name: string }[])
      .map((c) => c.name);
    expect(columns).toContain("log");
  });
});
