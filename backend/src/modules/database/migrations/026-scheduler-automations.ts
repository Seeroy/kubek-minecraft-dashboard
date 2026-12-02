import type { Database } from "bun:sqlite";
import { randomUUID } from "crypto";
import { columnsOf, rebuildTable } from "./migration.types";

const shortId = () => randomUUID().slice(0, 8);

interface OldRow {
  id: string;
  mode: string;
  schedulePayload: string;
  action: string;
  actionPayload: string;
}

const COUNTDOWN_TEXT: Record<string, string> = {
  server_stop: "&eServer stops in {time}",
  server_restart: "&eServer restarts in {time}",
};

const POWER: Record<string, string> = {
  server_start: "start",
  server_stop: "stop",
  server_restart: "restart",
};

function parse(json: string): Record<string, any> {
  try {
    return JSON.parse(json) ?? {};
  } catch {
    return {};
  }
}

/** One old action becomes steps, skipIfPlayersOnline becomes a condition */
export function convertLegacyTask(row: OldRow): {
  triggers: unknown[];
  conditions: unknown;
  steps: unknown[];
} {
  const schedule = { ...parse(row.schedulePayload), mode: row.mode };
  const action = parse(row.actionPayload);
  const steps: unknown[] = [];
  const conditions: { match: "all"; items: unknown[] } = { match: "all", items: [] };

  switch (row.action) {
    case "server_start":
    case "server_stop":
    case "server_restart":
      if (action.skipIfPlayersOnline) {
        conditions.items.push({ type: "metric", metric: "players_online", op: "eq", value: 0 });
      }
      if (action.countdownSec) {
        steps.push({
          id: shortId(),
          type: "countdown",
          seconds: action.countdownSec,
          message: action.countdownMessage || COUNTDOWN_TEXT[row.action] || "{time}",
        });
      }
      steps.push({ id: shortId(), type: "power", action: POWER[row.action] });
      break;
    case "server_command":
      steps.push({ id: shortId(), type: "command", command: action.command ?? "" });
      break;
    case "backup_create":
      steps.push({
        id: shortId(),
        type: "backup",
        // The old {{date}} was a full timestamp, {stamp} keeps names apart
        nameTemplate: String(action.nameTemplate ?? "auto-{stamp}").replace(/\{\{\s*date\s*\}\}/g, "{stamp}"),
        description: action.description,
      });
      break;
    case "http_webhook":
      steps.push({
        id: shortId(),
        type: "webhook",
        url: action.url,
        method: action.method ?? "POST",
        headers: action.headers,
        body: action.body,
      });
      break;
  }

  return {
    triggers: [{ id: shortId(), type: "schedule", schedule }],
    conditions,
    steps,
  };
}

// Tasks become triggers, conditions and steps, runs get a step log
export function schedulerAutomations(db: Database): void {
  if (!columnsOf(db, "scheduled_tasks").includes("triggers")) {
    const rows = db
      .query("SELECT id, mode, schedulePayload, action, actionPayload FROM scheduled_tasks")
      .all() as OldRow[];

    db.run("ALTER TABLE scheduled_tasks ADD COLUMN triggers TEXT NOT NULL DEFAULT '[]'");
    db.run("ALTER TABLE scheduled_tasks ADD COLUMN conditions TEXT NOT NULL DEFAULT '{\"match\":\"all\",\"items\":[]}'");
    db.run("ALTER TABLE scheduled_tasks ADD COLUMN steps TEXT NOT NULL DEFAULT '[]'");
    db.run("ALTER TABLE scheduled_tasks ADD COLUMN options TEXT NOT NULL DEFAULT '{}'");

    const update = db.prepare(
      "UPDATE scheduled_tasks SET triggers = ?, conditions = ?, steps = ? WHERE id = ?",
    );
    for (const row of rows) {
      const converted = convertLegacyTask(row);
      update.run(
        JSON.stringify(converted.triggers),
        JSON.stringify(converted.conditions),
        JSON.stringify(converted.steps),
        row.id,
      );
    }

    rebuildTable(db, "scheduled_tasks", {
      define: (name) => `CREATE TABLE ${name} (
        id TEXT PRIMARY KEY,
        serverId TEXT NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        timezone TEXT,
        triggers TEXT NOT NULL,
        conditions TEXT NOT NULL,
        steps TEXT NOT NULL,
        options TEXT NOT NULL,
        ownerId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        createdAt INTEGER NOT NULL,
        updatedAt INTEGER NOT NULL
      )`,
      columns: `id, serverId, name, enabled, timezone, triggers, conditions,
        steps, options, ownerId, createdAt, updatedAt`,
      select: `SELECT id, serverId, name, enabled, timezone, triggers, conditions,
        steps, options, ownerId, createdAt, updatedAt FROM scheduled_tasks`,
      indexes: [
        "CREATE INDEX idx_scheduled_tasks_server_id ON scheduled_tasks (serverId)",
        "CREATE INDEX idx_scheduled_tasks_enabled ON scheduled_tasks (enabled)",
      ],
    });
  }

  const columns =
    "id, taskId, startedAt, finishedAt, durationMs, status, triggeredBy, output, error";
  rebuildTable(db, "scheduled_task_runs", {
    define: (name) => `CREATE TABLE ${name} (
      id TEXT PRIMARY KEY,
      taskId TEXT NOT NULL REFERENCES scheduled_tasks(id) ON DELETE CASCADE,
      startedAt INTEGER NOT NULL,
      finishedAt INTEGER,
      durationMs INTEGER,
      status TEXT NOT NULL CHECK (status IN ('running', 'success', 'failed', 'skipped')),
      triggeredBy TEXT NOT NULL CHECK (triggeredBy IN ('cron', 'manual', 'once', 'event', 'task')),
      output TEXT,
      error TEXT,
      log TEXT
    )`,
    columns,
    select: `SELECT ${columns} FROM scheduled_task_runs`,
    indexes: [
      "CREATE INDEX idx_task_runs_task_id ON scheduled_task_runs (taskId, startedAt DESC)",
    ],
  });
}
