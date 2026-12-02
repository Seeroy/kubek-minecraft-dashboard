import type { AppEventsService } from "@/core/events/app-events.service";
import type { BackupCreatorService } from "@/modules/backups/backup-creator.service";
import type { CompanionService } from "@/modules/companion/companion.service";
import type { ScheduledTaskRunsRepository } from "@/modules/database/repositories/scheduled-task-runs.repository";
import type { ScheduledTasksRepository } from "@/modules/database/repositories/scheduled-tasks.repository";
import type { ServersRepository } from "@/modules/database/repositories/servers.repository";
import type { UsersRepository } from "@/modules/database/repositories/users.repository";
import type { ServerInstance } from "@/modules/instances/instance";
import type { InstancesRegistry } from "@/modules/instances/instances.registry";
import type { TasksService } from "@/modules/tasks/tasks.service";
import { fake } from "@/testing/fake";
import { userWith } from "@/testing/user";
import { beforeEach, describe, expect, test } from "bun:test";
import { AccessArea } from "@shared/access/areas";
import {
  type ConditionSet,
  ConditionType,
  type IScheduledTask,
  type IScheduledTaskRun,
  PowerAction,
  ScheduledRunStatus,
  ScheduledRunTrigger,
  type SchedulerStep,
  StepType,
} from "@shared/types/scheduler.types";
import type { IServer } from "@shared/types/server/server.types";
import { ServerStatus } from "@shared/types/server/server.types";
import type { IUser } from "@shared/types/user.types";
import type { MessengerClient } from "./engine/messenger-client";
import type { ServerProbeService } from "./engine/server-probe.service";
import { type RunRequest, ScheduledTaskExecutor } from "./scheduled-task-executor";
import type { WebhookClient } from "./webhook-client";

let commands: string[];
let accepting: boolean;
let restarted: number;
let status: string;
let companion: { connected: boolean; finishes: boolean };
let countdowns: { seconds: number; message: string }[];
let emitted: { event: string; payload: any }[];
let runs: Map<string, IScheduledTaskRun>;
let tasks: Map<string, IScheduledTask>;
let owner: IUser | null;
let webhookResult: () => Promise<string>;
let executor: ScheduledTaskExecutor;

const admin = () =>
  userWith({}, { id: "admin", isAdmin: true });

const running: ConditionSet = {
  match: "all",
  items: [{ type: ConditionType.SERVER_STATUS, status: ServerStatus.RUNNING }],
};

function task(steps: SchedulerStep[], extra: Partial<IScheduledTask> = {}): IScheduledTask {
  const t: IScheduledTask = {
    id: "t1",
    serverId: "srv",
    name: "Task one",
    enabled: true,
    timezone: "UTC",
    triggers: [],
    conditions: { match: "all", items: [] },
    steps,
    options: {},
    ownerId: "admin",
    createdAt: 0,
    updatedAt: 0,
    lastRunAt: null,
    lastRunStatus: null,
    lastRunError: null,
    ...extra,
  };
  tasks.set(t.id, t);
  return t;
}

const cmd = (id: string, command = `say ${id}`, extra: Partial<SchedulerStep> = {}) =>
  ({ id, type: StepType.COMMAND, command, ...extra }) as SchedulerStep;

beforeEach(() => {
  commands = [];
  accepting = true;
  restarted = 0;
  status = ServerStatus.RUNNING;
  companion = { connected: false, finishes: true };
  countdowns = [];
  emitted = [];
  runs = new Map();
  tasks = new Map();
  owner = admin();
  webhookResult = () => Promise.resolve("200 OK");

  const instance = fake<ServerInstance>({
    input: (command) => {
      if (!accepting) return false;
      commands.push(command);
      return true;
    },
    restart: () => {
      restarted++;
      return Promise.resolve(true);
    },
  });

  let seq = 0;
  executor = new ScheduledTaskExecutor(
    fake<ScheduledTaskRunsRepository>({
      create: (input) => {
        const run = { id: `run${++seq}`, ...input };
        runs.set(run.id, run);
        return { ...run };
      },
      update: (id, fields) => {
        const run = runs.get(id);
        if (run) runs.set(id, { ...run, ...fields });
      },
      pruneOlderThan: () => 0,
    }),
    fake<ScheduledTasksRepository>({ findById: (id) => tasks.get(id) ?? null }),
    fake<UsersRepository>({ findById: () => owner }),
    fake<ServersRepository>({
      findById: () => fake<IServer>({ name: "Survival", status: status as ServerStatus }),
    }),
    fake<InstancesRegistry>({ getByServerId: () => instance }),
    fake<BackupCreatorService>(),
    fake<TasksService>(),
    fake<WebhookClient>({ invoke: () => webhookResult() }),
    fake<CompanionService>({
      isConnected: () => companion.connected,
      countdown: (_id, seconds, message) => {
        countdowns.push({ seconds, message });
        return Promise.resolve(companion.finishes);
      },
    }),
    fake<MessengerClient>(),
    fake<ServerProbeService>({
      baseVars: () => ({ server: "Survival", online: "0" }),
      probe: () => ({
        status: () => status,
        metric: () => Promise.resolve(null),
        playerOnline: () => null,
        companionConnected: () => companion.connected,
      }),
    }),
    fake<AppEventsService>({
      emit: (event, payload) => {
        emitted.push({ event, payload });
      },
    }),
  );
});

const run = (t: IScheduledTask, extra: Partial<RunRequest> = {}) =>
  executor.execute({ task: t, trigger: ScheduledRunTrigger.MANUAL, ...extra });

async function mustRun(t: IScheduledTask, extra: Partial<RunRequest> = {}) {
  const result = await run(t, extra);
  if (!result) throw new Error("run left no record");
  return result;
}

const stepLog = (r: IScheduledTaskRun) =>
  r.log!.steps.map((s) => ({
    id: s.stepId,
    status: s.status,
    depth: s.depth,
    ...(s.branch ? { branch: s.branch } : {}),
  }));

describe("steps", () => {
  test("run in order with variables rendered", async () => {
    const result = await mustRun(
      task([cmd("a", "say hi {player} on {server}"), cmd("b", "say {task}\nsay two")]),
      { vars: { player: "Steve" } },
    );
    expect(result.status).toBe(ScheduledRunStatus.SUCCESS);
    expect(commands).toEqual(["say hi Steve on Survival", "say Task one", "say two"]);
    expect(stepLog(result)).toEqual([
      { id: "a", status: "success", depth: 0 },
      { id: "b", status: "success", depth: 0 },
    ]);
    expect(result.output).toBe("sent 2 commands");
    // The stored row matches what came back
    expect(runs.get(result.id)).toMatchObject({ status: ScheduledRunStatus.SUCCESS });
  });

  test("a failing step stops the run", async () => {
    accepting = false;
    const result = await mustRun(task([cmd("a"), cmd("b")]));
    expect(result.status).toBe(ScheduledRunStatus.FAILED);
    expect(result.error).toBe("Server is not running, cannot send a command");
    expect(stepLog(result)).toEqual([{ id: "a", status: "failed", depth: 0 }]);
  });

  test("continueOnError lets the run go on", async () => {
    let calls = 0;
    webhookResult = () =>
      ++calls === 1 ? Promise.reject(new Error("503")) : Promise.resolve("200");
    const hook = (id: string, continueOnError?: boolean): SchedulerStep => ({
      id,
      type: StepType.WEBHOOK,
      url: "https://example.com",
      method: "POST",
      continueOnError,
    });
    const result = await mustRun(task([hook("a", true), hook("b")]));
    expect(result.status).toBe(ScheduledRunStatus.SUCCESS);
    expect(stepLog(result)).toEqual([
      { id: "a", status: "failed", depth: 0 },
      { id: "b", status: "success", depth: 0 },
    ]);
    expect(result.log!.steps[0].error).toBe("503");
  });

  test("a condition step takes the then branch and logs depth", async () => {
    const result = await mustRun(
      task([
        {
          id: "c",
          type: StepType.CONDITION,
          conditions: running,
          then: [cmd("yes")],
          else: [cmd("no")],
        },
        cmd("after"),
      ]),
    );
    expect(commands).toEqual(["say yes", "say after"]);
    expect(stepLog(result)).toEqual([
      { id: "c", status: "success", depth: 0, branch: "then" },
      { id: "yes", status: "success", depth: 1 },
      { id: "after", status: "success", depth: 0 },
    ]);
    expect(result.log!.steps[0].output).toBe("met");
  });

  test("a condition step takes the else branch when unmet", async () => {
    status = ServerStatus.STOPPED;
    const result = await mustRun(
      task([
        {
          id: "c",
          type: StepType.CONDITION,
          conditions: running,
          then: [cmd("yes")],
          else: [
            {
              id: "c2",
              type: StepType.CONDITION,
              conditions: { match: "all", items: [] },
              then: [cmd("deep")],
              else: [],
            },
          ],
        },
      ]),
    );
    expect(commands).toEqual(["say deep"]);
    expect(stepLog(result)).toEqual([
      { id: "c", status: "success", depth: 0, branch: "else" },
      { id: "c2", status: "success", depth: 1, branch: "then" },
      { id: "deep", status: "success", depth: 2 },
    ]);
    expect(result.log!.steps[0].output).toBe("not met: status is running");
  });

  test("exit stops the run without failing it, from inside a branch too", async () => {
    const result = await mustRun(
      task([
        cmd("a"),
        {
          id: "c",
          type: StepType.CONDITION,
          conditions: running,
          then: [{ id: "x", type: StepType.EXIT }, cmd("b")],
          else: [],
        },
        cmd("c2"),
      ]),
    );
    expect(result.status).toBe(ScheduledRunStatus.SUCCESS);
    expect(commands).toEqual(["say a"]);
    expect(stepLog(result).map((s) => s.id)).toEqual(["a", "c", "x"]);
  });

  test("a step the owner can no longer run fails", async () => {
    owner = userWith({ [AccessArea.SCHEDULER]: "write" }, { id: "admin" });
    const result = await mustRun(
      task([{ id: "p", type: StepType.POWER, action: PowerAction.RESTART }]),
    );
    expect(result.status).toBe(ScheduledRunStatus.FAILED);
    expect(result.error).toContain("can no longer run this step");
    expect(restarted).toBe(0);
  });

  test("a task without an owner fails", async () => {
    owner = null;
    const result = await mustRun(task([cmd("a")]));
    expect(result.status).toBe(ScheduledRunStatus.FAILED);
    expect(result.error).toBe("Task owner no longer exists");
    expect(commands).toEqual([]);
  });

  test("a power step marks the task for echo suppression", async () => {
    const t = task([{ id: "p", type: StepType.POWER, action: PowerAction.RESTART }]);
    expect(executor.powerTouchedAt.has(t.id)).toBe(false);
    const result = await mustRun(t);
    expect(result.output).toBe("restarted");
    expect(restarted).toBe(1);
    expect(executor.powerTouchedAt.get(t.id)).toBeNumber();
  });

  test("a countdown keeps {time} for the time left", async () => {
    companion = { connected: true, finishes: true };
    await mustRun(
      task([{ id: "cd", type: StepType.COUNTDOWN, seconds: 30, message: "&e{time} {s}" }]),
    );
    expect(countdowns).toEqual([{ seconds: 30, message: "&e{time} {s}" }]);
  });

  test("a cancelled countdown skips the rest of the run", async () => {
    companion = { connected: true, finishes: false };
    const result = await mustRun(
      task([
        { id: "cd", type: StepType.COUNTDOWN, seconds: 30, message: "&e{player} {s}" },
        { id: "p", type: StepType.POWER, action: PowerAction.RESTART },
      ]),
      { vars: { player: "Steve" } },
    );
    expect(countdowns).toEqual([{ seconds: 30, message: "&eSteve {s}" }]);
    expect(result.status).toBe(ScheduledRunStatus.SKIPPED);
    expect(result.output).toBe("countdown was cancelled");
    expect(stepLog(result)).toEqual([{ id: "cd", status: "skipped", depth: 0 }]);
    expect(restarted).toBe(0);
  });

  test("a chat message without Companion is said without colors", async () => {
    await mustRun(
      task([{ id: "m", type: StepType.MESSAGE, text: "&aHi {player}", display: "chat" }]),
      { vars: { player: "Alex" } },
    );
    expect(commands).toEqual(["say Hi Alex"]);
  });

  test("a notify step emits a message for the chosen people", async () => {
    await mustRun(
      task([
        {
          id: "n",
          type: StepType.NOTIFY,
          text: "{player} joined",
          recipients: "server",
          channels: ["inbox"],
        },
      ]),
      { vars: { player: "Steve" } },
    );
    expect(emitted).toEqual([
      {
        event: "scheduler.message",
        payload: {
          params: {
            serverId: "srv",
            serverName: "Survival",
            taskId: "t1",
            taskName: "Task one",
            text: "Steve joined",
          },
          userIds: "server",
          channels: ["inbox"],
        },
      },
    ]);
  });
});

describe("task conditions", () => {
  test("unmet conditions leave no trace unless asked", async () => {
    status = ServerStatus.STOPPED;
    const t = task([cmd("a")], { conditions: running });
    expect(await run(t, { trigger: ScheduledRunTrigger.EVENT })).toBeNull();
    expect(runs.size).toBe(0);
    expect(commands).toEqual([]);
  });

  test("unmet conditions are saved as skipped with what failed", async () => {
    status = ServerStatus.STOPPED;
    const t = task([cmd("a")], { conditions: running });
    const result = await mustRun(t, { recordSkipped: true, reason: "cron" });
    expect(result.status).toBe(ScheduledRunStatus.SKIPPED);
    expect(result.log).toMatchObject({
      reason: "cron",
      unmet: ["status is running"],
      steps: [],
    });
    expect(runs.size).toBe(1);
    expect(commands).toEqual([]);
  });

  test("a manual run skips the conditions", async () => {
    status = ServerStatus.STOPPED;
    const t = task([cmd("a")], { conditions: running });
    const result = await mustRun(t, { skipConditions: true });
    expect(result.status).toBe(ScheduledRunStatus.SUCCESS);
    expect(commands).toEqual(["say a"]);
  });
});

describe("run_task", () => {
  test("runs another task with the same variables", async () => {
    task([cmd("inner", "say {player}")], { id: "t2", name: "Inner" });
    const outer = task([{ id: "r", type: StepType.RUN_TASK, taskId: "t2" }]);
    const result = await mustRun(outer, { vars: { player: "Steve" } });
    expect(result.status).toBe(ScheduledRunStatus.SUCCESS);
    expect(result.output).toBe('"Inner" done');
    expect(commands).toEqual(["say Steve"]);
    const inner = [...runs.values()].find((r) => r.taskId === "t2");
    expect(inner?.triggeredBy).toBe(ScheduledRunTrigger.TASK);
  });

  test("a loop between tasks is stopped", async () => {
    task([{ id: "back", type: StepType.RUN_TASK, taskId: "t1" }], { id: "t2", name: "Inner" });
    const outer = task([{ id: "r", type: StepType.RUN_TASK, taskId: "t2" }]);
    const result = await mustRun(outer);
    expect(result.status).toBe(ScheduledRunStatus.FAILED);
    expect(result.error).toBe(`"Inner" failed: A task can't run itself in a loop`);
  });

  test("a chain deeper than three tasks is stopped", async () => {
    task([{ id: "s", type: StepType.RUN_TASK, taskId: "t4" }], { id: "t3", name: "Three" });
    task([cmd("d")], { id: "t4", name: "Four" });
    task([{ id: "s", type: StepType.RUN_TASK, taskId: "t3" }], { id: "t2", name: "Two" });
    const result = await mustRun(task([{ id: "s", type: StepType.RUN_TASK, taskId: "t2" }]));
    expect(result.status).toBe(ScheduledRunStatus.FAILED);
    expect(result.error).toContain("at most 3 deep");
    expect(commands).toEqual([]);
  });

  test("a task of another server can't be run", async () => {
    task([cmd("x")], { id: "t2", serverId: "other" });
    const result = await mustRun(task([{ id: "s", type: StepType.RUN_TASK, taskId: "t2" }]));
    expect(result.error).toBe("Task to run no longer exists");
  });
});

describe("failures and overlap", () => {
  test("notifyOnFailure tells the owner", async () => {
    accepting = false;
    await mustRun(task([cmd("a")], { options: { notifyOnFailure: true } }));
    expect(emitted).toEqual([
      {
        event: "scheduler.failed",
        payload: {
          params: {
            serverId: "srv",
            serverName: "Survival",
            taskId: "t1",
            taskName: "Task one",
            error: "Server is not running, cannot send a command",
          },
          ownerId: "admin",
        },
      },
    ]);
  });

  test("no failure notice without the option or on success", async () => {
    accepting = false;
    await mustRun(task([cmd("a")]));
    accepting = true;
    await mustRun(task([cmd("a")], { options: { notifyOnFailure: true } }));
    expect(emitted).toEqual([]);
  });

  test("a second run of a busy task is dropped", async () => {
    let release!: (v: string) => void;
    webhookResult = () => new Promise((r) => (release = r));
    const t = task([
      { id: "w", type: StepType.WEBHOOK, url: "https://example.com", method: "GET" },
    ]);
    const first = run(t);
    await Bun.sleep(0);
    expect(executor.isRunning(t.id)).toBe(true);
    expect(await run(t)).toBeNull();
    release("200");
    expect((await first)?.status).toBe(ScheduledRunStatus.SUCCESS);
    expect(executor.isRunning(t.id)).toBe(false);
  });
});
