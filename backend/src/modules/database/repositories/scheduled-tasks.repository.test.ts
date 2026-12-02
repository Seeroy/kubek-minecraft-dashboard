import type { Database } from "bun:sqlite";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  setSystemTime,
  test,
} from "bun:test";
import { testUser } from "@/testing/user";
import { memoryDatabase, sqliteProvider } from "@/testing/sqlite";
import {
  CompareOp,
  ConditionType,
  MetricKind,
  PowerAction,
  ScheduledRunStatus,
  ScheduledRunTrigger,
  ScheduleMode,
  StepType,
  TriggerType,
} from "@shared/types/scheduler.types";
import { ServerStatus } from "@shared/types/server/server.types";
import {
  type ScheduledTaskCreate,
  ScheduledTasksRepository,
} from "./scheduled-tasks.repository";
import { ScheduledTaskRunsRepository } from "./scheduled-task-runs.repository";
import { ServersRepository } from "./servers.repository";
import { UsersRepository } from "./users.repository";

let tasks: ScheduledTasksRepository;
let runs: ScheduledTaskRunsRepository;
let users: UsersRepository;
let serverId: string;
let otherServerId: string;
let db: Database;

const taskInput = (
  name: string,
  extra: Partial<ScheduledTaskCreate> = {},
): ScheduledTaskCreate => ({
  serverId,
  name,
  enabled: true,
  timezone: null,
  triggers: [
    {
      id: "tr",
      type: TriggerType.SCHEDULE,
      schedule: { mode: ScheduleMode.CRON, expression: "0 4 * * *" },
    },
  ],
  conditions: { match: "all", items: [] },
  steps: [{ id: "s1", type: StepType.POWER, action: PowerAction.RESTART }],
  options: {},
  ownerId: "alice",
  ...extra,
});

const finishedRun = (
  taskId: string,
  startedAt: number,
  status: ScheduledRunStatus,
  error: string | null = null,
) =>
  runs.create({
    taskId,
    serverId,
    startedAt,
    finishedAt: status === ScheduledRunStatus.RUNNING ? null : startedAt + 5,
    durationMs: status === ScheduledRunStatus.RUNNING ? null : 5,
    status,
    triggeredBy: ScheduledRunTrigger.CRON,
    output: null,
    error,
    log: null,
  });

beforeEach(() => {
  setSystemTime(new Date(1_000_000));
  db = memoryDatabase();
  const provider = sqliteProvider(db);
  tasks = new ScheduledTasksRepository(provider);
  runs = new ScheduledTaskRunsRepository(provider);
  users = new UsersRepository(provider);
  const servers = new ServersRepository(provider);
  users.create(testUser("alice"));
  const server = (name: string) =>
    servers.create({
      name,
      status: ServerStatus.STOPPED,
      restartOnError: { enabled: false, attempts: 0 },
      blueprintId: "paper",
      variables: {},
    }).id;
  serverId = server("Lobby");
  otherServerId = server("Survival");
});

afterEach(() => {
  setSystemTime();
});

describe("ScheduledTasksRepository", () => {
  test("a task reads back with its triggers, conditions, steps and options", () => {
    const created = tasks.create(
      taskInput("say hi", {
        timezone: "Europe/Moscow",
        triggers: [
          {
            id: "tr",
            type: TriggerType.SCHEDULE,
            schedule: { mode: ScheduleMode.CRON, expression: "0 4 * * *" },
          },
          { id: "tr2", type: TriggerType.CONSOLE, pattern: "Done \\((.+)\\)" },
        ],
        conditions: {
          match: "all",
          items: [
            {
              type: ConditionType.METRIC,
              metric: MetricKind.PLAYERS_ONLINE,
              op: CompareOp.EQ,
              value: 0,
            },
          ],
        },
        steps: [{ id: "s1", type: StepType.COMMAND, command: "say hi" }],
        options: { cooldownSec: 60, notifyOnFailure: true },
      }),
    );

    expect(tasks.findById(created.id)).toEqual({
      id: created.id,
      serverId,
      name: "say hi",
      enabled: true,
      timezone: "Europe/Moscow",
      triggers: [
        {
          id: "tr",
          type: TriggerType.SCHEDULE,
          schedule: { mode: ScheduleMode.CRON, expression: "0 4 * * *" },
        },
        { id: "tr2", type: TriggerType.CONSOLE, pattern: "Done \\((.+)\\)" },
      ],
      conditions: {
        match: "all",
        items: [
          {
            type: ConditionType.METRIC,
            metric: MetricKind.PLAYERS_ONLINE,
            op: CompareOp.EQ,
            value: 0,
          },
        ],
      },
      steps: [{ id: "s1", type: StepType.COMMAND, command: "say hi" }],
      options: { cooldownSec: 60, notifyOnFailure: true },
      ownerId: "alice",
      createdAt: 1_000_000,
      updatedAt: 1_000_000,
      lastRunAt: null,
      lastRunStatus: null,
      lastRunError: null,
    });
  });

  test("update replaces the steps and triggers it is given", () => {
    const created = tasks.create(taskInput("t"));
    const stored = tasks.update(created.id, {
      triggers: [],
      steps: [{ id: "s2", type: StepType.EXIT }],
    });
    expect(stored?.triggers).toEqual([]);
    expect(stored?.steps).toEqual([{ id: "s2", type: StepType.EXIT }]);
    expect(stored?.conditions).toEqual(created.conditions);
  });

  test("broken JSON columns fall back to empty values", () => {
    const created = tasks.create(taskInput("t"));
    db.run(
      "UPDATE scheduled_tasks SET triggers = 'x', conditions = '{', steps = 'null', options = '' WHERE id = ?",
      [created.id],
    );
    expect(tasks.findById(created.id)).toMatchObject({
      triggers: [],
      conditions: { match: "all", items: [] },
      steps: [],
      options: {},
    });
  });

  test("the last run is the newest finished one, running runs are ignored", () => {
    const task = tasks.create(taskInput("t"));
    finishedRun(task.id, 100, ScheduledRunStatus.SUCCESS);
    finishedRun(task.id, 200, ScheduledRunStatus.FAILED, "server offline");
    finishedRun(task.id, 300, ScheduledRunStatus.RUNNING);

    expect(tasks.findById(task.id)).toMatchObject({
      lastRunAt: 205,
      lastRunStatus: ScheduledRunStatus.FAILED,
      lastRunError: "server offline",
    });
  });

  test("lists newest first, per server, and only enabled ones on request", () => {
    const first = tasks.create(taskInput("first"));
    setSystemTime(new Date(2_000_000));
    const second = tasks.create(taskInput("second", { enabled: false }));
    setSystemTime(new Date(3_000_000));
    const other = tasks.create(taskInput("other", { serverId: otherServerId }));

    expect(tasks.findAll().map((t) => t.id)).toEqual([
      other.id,
      second.id,
      first.id,
    ]);
    expect(tasks.findByServerId(serverId).map((t) => t.id)).toEqual([
      second.id,
      first.id,
    ]);
    expect(
      tasks
        .findEnabled()
        .map((t) => t.id)
        .sort(),
    ).toEqual([first.id, other.id].sort());
  });

  test("update merges fields and bumps updatedAt", () => {
    const created = tasks.create(taskInput("t"));
    setSystemTime(new Date(1_500_000));

    const updated = tasks.update(created.id, {
      enabled: false,
      name: "renamed",
    });

    expect(updated).toEqual({
      ...created,
      enabled: false,
      name: "renamed",
      updatedAt: 1_500_000,
    });
    expect(tasks.update("nope", { enabled: false })).toBeNull();
  });

  test("deleting a task removes its runs", () => {
    const task = tasks.create(taskInput("t"));
    const run = finishedRun(task.id, 100, ScheduledRunStatus.SUCCESS);

    expect(tasks.delete(task.id)).toBe(true);
    expect(tasks.delete(task.id)).toBe(false);
    expect(runs.findById(run.id)).toBeNull();
  });

  test("deleting the owner removes their tasks", () => {
    tasks.create(taskInput("t"));
    users.delete("alice");
    expect(tasks.findAll()).toEqual([]);
  });

  test("a task needs an existing server and owner", () => {
    expect(() => tasks.create(taskInput("t", { serverId: "ghost" }))).toThrow(
      "FOREIGN KEY constraint failed",
    );
    expect(() => tasks.create(taskInput("t", { ownerId: "ghost" }))).toThrow(
      "FOREIGN KEY constraint failed",
    );
  });
});
