import { AppEventsService } from "@/core/events/app-events.service";
import { getErrorMessage } from "@/core/utils/error";
import { BackupCreatorService } from "@/modules/backups/backup-creator.service";
import { CompanionService } from "@/modules/companion/companion.service";
import { ScheduledTaskRunsRepository } from "@/modules/database/repositories/scheduled-task-runs.repository";
import { ScheduledTasksRepository } from "@/modules/database/repositories/scheduled-tasks.repository";
import { ServersRepository } from "@/modules/database/repositories/servers.repository";
import { UsersRepository } from "@/modules/database/repositories/users.repository";
import { InstancesRegistry } from "@/modules/instances/instances.registry";
import { TasksService } from "@/modules/tasks/tasks.service";
import { Injectable, Logger } from "@nestjs/common";
import { BackupType } from "@shared/types/backup.types";
import {
  type IRunLog,
  type IRunStepLog,
  type IScheduledTask,
  type IScheduledTaskRun,
  PlayerAction,
  PowerAction,
  ScheduledRunStatus,
  ScheduledRunTrigger,
  type SchedulerStep,
  StepType,
} from "@shared/types/scheduler.types";
import { TaskStatus } from "@shared/types/task.types";
import type { IUser } from "@shared/types/user.types";
import { canRunStep } from "./action-access";
import { evaluateConditions } from "./engine/conditions";
import { MessengerClient } from "./engine/messenger-client";
import { ServerProbeService } from "./engine/server-probe.service";
import {
  humanSeconds,
  render,
  renderCommand,
  type TemplateVars,
  timeVars,
} from "./engine/templating";
import { WebhookClient } from "./webhook-client";

const RUNS_HISTORY_LIMIT = 100;
const MAX_CHAIN = 3;
const STATUS_POLL_MS = 1000;
const OUTPUT_CHARS = 1000;
// Without Companion the countdown is said in chat at these marks
const SAY_MARKS = [600, 300, 120, 60, 30, 10, 5, 4, 3, 2, 1];
const PLAYER_NAME = /^[A-Za-z0-9_.\-]{1,32}$/;

export interface RunRequest {
  task: IScheduledTask;
  trigger: ScheduledRunTrigger;
  /** What fired it, shown in the history */
  reason?: string;
  /** Variables the trigger brings, like player */
  vars?: TemplateVars;
  /** Manual runs skip the task conditions */
  skipConditions?: boolean;
  /** Event runs that don't pass the conditions leave no trace, the rest are saved as skipped */
  recordSkipped?: boolean;
  /** Task ids up the run_task chain */
  chain?: string[];
  /** Called with the record as soon as the run is saved as running */
  onStart?: (run: IScheduledTaskRun) => void;
}

interface RunContext {
  task: IScheduledTask;
  owner: IUser;
  vars: TemplateVars;
  log: IRunLog;
  runId: string;
  chain: string[];
  lastOutput: string | null;
  stopped: boolean;
  /** Set when a power step ran, the trigger engine mutes its own echo */
  touchedPower: boolean;
}

/** Stops the chain, the run fails with this message */
class StepFailed extends Error {}

/** Stops the chain without failing, a cancelled countdown */
class StopRun extends Error {}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Runs task steps for the owner and keeps the history */
@Injectable()
export class ScheduledTaskExecutor {
  private readonly logger = new Logger(ScheduledTaskExecutor.name);
  // In flight guard, one run of a task at a time
  private readonly runningTasks = new Set<string>();
  /** Last time a run of the task touched server power */
  readonly powerTouchedAt = new Map<string, number>();

  constructor(
    private readonly runsRepo: ScheduledTaskRunsRepository,
    private readonly tasksRepo: ScheduledTasksRepository,
    private readonly usersRepo: UsersRepository,
    private readonly serversRepo: ServersRepository,
    private readonly instancesRegistry: InstancesRegistry,
    private readonly backupCreator: BackupCreatorService,
    private readonly tasksService: TasksService,
    private readonly webhook: WebhookClient,
    private readonly companion: CompanionService,
    private readonly messenger: MessengerClient,
    private readonly probe: ServerProbeService,
    private readonly events: AppEventsService,
  ) {}

  isRunning(taskId: string): boolean {
    return this.runningTasks.has(taskId);
  }

  /** null when nothing was saved */
  async execute(req: RunRequest): Promise<IScheduledTaskRun | null> {
    const { task } = req;
    if (this.runningTasks.has(task.id)) {
      this.logger.warn(`Task ${task.id} skipped: previous run still in progress`);
      return null;
    }
    this.runningTasks.add(task.id);
    try {
      return await this.run(req);
    } finally {
      this.runningTasks.delete(task.id);
    }
  }

  private async run(req: RunRequest): Promise<IScheduledTaskRun | null> {
    const { task, trigger } = req;
    const startedAt = Date.now();
    const vars: TemplateVars = {
      ...this.probe.baseVars(task.serverId),
      ...timeVars(startedAt, task.timezone),
      task: task.name,
      trigger: req.reason ?? trigger,
      ...req.vars,
    };
    const log: IRunLog = { reason: req.reason, vars: req.vars, steps: [] };

    const owner = this.usersRepo.findById(task.ownerId);
    if (owner && !req.skipConditions) {
      const result = await evaluateConditions(task.conditions, {
        probe: this.probe.probe(task.serverId),
        vars,
        now: startedAt,
        timezone: task.timezone,
      });
      if (!result.ok) {
        if (!req.recordSkipped) return null;
        return this.save(task, trigger, startedAt, {
          status: ScheduledRunStatus.SKIPPED,
          output: "conditions not met",
          log: { ...log, unmet: result.unmet },
        });
      }
    }

    const run = this.runsRepo.create({
      taskId: task.id,
      serverId: task.serverId,
      startedAt,
      finishedAt: null,
      durationMs: null,
      status: ScheduledRunStatus.RUNNING,
      triggeredBy: trigger,
      output: null,
      error: null,
      log,
    });
    req.onStart?.(run);

    let status = ScheduledRunStatus.SUCCESS;
    let error: string | null = null;
    let output: string | null = null;
    const ctx: RunContext = {
      task,
      owner: owner!,
      vars,
      log,
      runId: run.id,
      chain: [...(req.chain ?? []), task.id],
      lastOutput: null,
      stopped: false,
      touchedPower: false,
    };

    try {
      if (!owner) throw new StepFailed("Task owner no longer exists");
      await this.runSteps(ctx, task.steps, 0);
      output = ctx.lastOutput;
    } catch (e: unknown) {
      if (e instanceof StopRun) {
        status = ScheduledRunStatus.SKIPPED;
        output = e.message;
      } else {
        status = ScheduledRunStatus.FAILED;
        error = getErrorMessage(e).slice(0, OUTPUT_CHARS);
        this.logger.error(`Task ${task.id} failed: ${error}`);
      }
    }
    if (ctx.touchedPower) this.powerTouchedAt.set(task.id, Date.now());

    const finishedAt = Date.now();
    this.runsRepo.update(run.id, {
      finishedAt,
      durationMs: finishedAt - startedAt,
      status,
      output,
      error,
      log,
    });
    this.runsRepo.pruneOlderThan(task.id, RUNS_HISTORY_LIMIT);

    if (status === ScheduledRunStatus.FAILED && task.options.notifyOnFailure) {
      this.events.emit("scheduler.failed", {
        params: { ...this.notifyParams(task), error: error ?? "" },
        ownerId: task.ownerId,
      });
    }

    return { ...run, finishedAt, durationMs: finishedAt - startedAt, status, output, error, log };
  }

  private save(
    task: IScheduledTask,
    trigger: ScheduledRunTrigger,
    startedAt: number,
    fields: Pick<IScheduledTaskRun, "status" | "output" | "log">,
  ): IScheduledTaskRun {
    const run = this.runsRepo.create({
      taskId: task.id,
      serverId: task.serverId,
      startedAt,
      finishedAt: Date.now(),
      durationMs: Date.now() - startedAt,
      triggeredBy: trigger,
      error: null,
      ...fields,
    });
    this.runsRepo.pruneOlderThan(task.id, RUNS_HISTORY_LIMIT);
    return run;
  }

  private async runSteps(ctx: RunContext, steps: SchedulerStep[], depth: number): Promise<void> {
    for (const step of steps) {
      if (ctx.stopped) return;
      await this.runStep(ctx, step, depth);
    }
  }

  private async runStep(ctx: RunContext, step: SchedulerStep, depth: number): Promise<void> {
    const entry: IRunStepLog = {
      stepId: step.id,
      type: step.type,
      status: "success",
      depth,
      startedAt: Date.now(),
      durationMs: 0,
    };
    ctx.log.steps.push(entry);
    const finish = () => {
      entry.durationMs = Date.now() - entry.startedAt;
      // Long runs show progress in the history
      this.runsRepo.update(ctx.runId, { log: ctx.log });
    };

    if (step.type === StepType.CONDITION) {
      const result = await evaluateConditions(step.conditions, {
        probe: this.probe.probe(ctx.task.serverId),
        vars: ctx.vars,
        now: Date.now(),
        timezone: ctx.task.timezone,
      });
      entry.branch = result.ok ? "then" : "else";
      entry.output = result.ok ? "met" : `not met: ${result.unmet.join(", ")}`;
      finish();
      await this.runSteps(ctx, result.ok ? step.then : step.else, depth + 1);
      return;
    }

    try {
      if (!canRunStep(ctx.owner, step.type, ctx.task.serverId)) {
        throw new Error("Task owner can no longer run this step on the server");
      }
      const output = await this.perform(ctx, step);
      entry.output = output?.slice(0, OUTPUT_CHARS);
      if (output) ctx.lastOutput = output;
      finish();
    } catch (e: unknown) {
      if (e instanceof StopRun) {
        entry.status = "skipped";
        entry.output = e.message;
        finish();
        throw e;
      }
      entry.status = "failed";
      entry.error = getErrorMessage(e).slice(0, OUTPUT_CHARS);
      finish();
      if (!step.continueOnError) throw new StepFailed(entry.error);
    }
  }

  private async perform(ctx: RunContext, step: SchedulerStep): Promise<string | null> {
    const { task, owner, vars } = ctx;
    switch (step.type) {
      case StepType.POWER:
        ctx.touchedPower = true;
        return this.power(task.serverId, step.action, owner);
      case StepType.COMMAND: {
        const lines = step.command
          .split("\n")
          .map((l) => renderCommand(l.trim(), vars))
          .filter(Boolean);
        for (const line of lines) this.send(task.serverId, line, owner);
        return lines.length === 1 ? `sent: ${lines[0]}` : `sent ${lines.length} commands`;
      }
      case StepType.MESSAGE:
        return this.message(task.serverId, render(step.text, vars), step.display, owner);
      case StepType.COUNTDOWN:
        return this.countdown(task.serverId, step.seconds, render(step.message, countdownVars(vars)), owner);
      case StepType.PLAYER:
        return this.playerAction(ctx, step.action, render(step.player, vars), step.reason);
      case StepType.WAIT:
        await sleep(step.seconds * 1000);
        return `waited ${humanSeconds(step.seconds)}`;
      case StepType.WAIT_STATUS:
        return this.waitStatus(task.serverId, step.status, step.timeoutSec);
      case StepType.BACKUP:
        return this.backup(task, render(step.nameTemplate, vars), step.description, owner);
      case StepType.RUN_TASK:
        return this.runTask(ctx, step.taskId);
      case StepType.EXIT:
        ctx.stopped = true;
        return "stopped here";
      case StepType.NOTIFY:
        this.events.emit("scheduler.message", {
          params: { ...this.notifyParams(task), text: render(step.text, vars) },
          userIds:
            step.recipients === "server"
              ? "server"
              : step.recipients === "users"
                ? (step.userIds ?? [])
                : [task.ownerId],
          channels: step.channels,
        });
        return `notification sent (${step.channels.join(", ")})`;
      case StepType.TELEGRAM:
        return this.messenger.telegram(step.chatId, render(step.text, vars), step.botToken);
      case StepType.DISCORD:
        return this.messenger.discord(step.webhookUrl, render(step.text, vars), step.username);
      case StepType.WEBHOOK:
        return this.webhook.invoke({
          url: step.url,
          method: step.method,
          headers: step.headers,
          body: step.body !== undefined ? render(step.body, vars) : undefined,
        });
      case StepType.CONDITION:
        return null;
    }
  }

  private async power(serverId: string, action: PowerAction, owner: IUser): Promise<string> {
    const inst = this.requireInstance(serverId);
    switch (action) {
      case PowerAction.START:
        if (!(await inst.start())) throw new Error("Server is already running or could not start");
        return "started";
      case PowerAction.STOP:
        if (!(await inst.stop(owner))) throw new Error("Server is not running or stop timed out");
        return "stopped";
      case PowerAction.RESTART:
        if (!(await inst.restart(owner))) throw new Error("Server is not running");
        return "restarted";
      case PowerAction.KILL:
        if (!(await inst.kill())) throw new Error("Server is not running");
        return "killed";
    }
  }

  private send(serverId: string, command: string, owner: IUser): void {
    const inst = this.requireInstance(serverId);
    if (!inst.input(command, owner)) throw new Error("Server is not running, cannot send a command");
  }

  private async message(
    serverId: string,
    text: string,
    display: "chat" | "title",
    owner: IUser,
  ): Promise<string> {
    if (this.companion.isConnected(serverId)) {
      if (display === "title") await this.companion.title(serverId, text);
      else await this.companion.broadcast(serverId, text);
      return display === "title" ? "title shown" : "message sent";
    }
    this.send(serverId, `say ${stripColors(text)}`, owner);
    return "said in chat";
  }

  private async countdown(
    serverId: string,
    seconds: number,
    template: string,
    owner: IUser,
  ): Promise<string> {
    const format = (s: number) =>
      template.replace(/\{s\}/g, String(s)).replace(/\{time\}/g, humanSeconds(s));
    if (this.companion.isConnected(serverId)) {
      const finished = await this.companion.countdown(serverId, seconds, template);
      if (!finished) throw new StopRun("countdown was cancelled");
      return `counted down ${humanSeconds(seconds)}`;
    }
    // Plain chat fallback, a mark every so often
    const marks = [seconds, ...SAY_MARKS.filter((m) => m < seconds)];
    let left = seconds;
    for (const mark of marks) {
      await sleep((left - mark) * 1000);
      left = mark;
      this.send(serverId, `say ${stripColors(format(mark))}`, owner);
    }
    await sleep(left * 1000);
    return `counted down ${humanSeconds(seconds)} in chat`;
  }

  private playerAction(
    ctx: RunContext,
    action: PlayerAction,
    player: string,
    reason?: string,
  ): string {
    const name = player.trim();
    if (!PLAYER_NAME.test(name)) throw new Error(`Invalid player name "${name}"`);
    const why = reason ? renderCommand(reason, ctx.vars).trim() : "";
    const command = {
      [PlayerAction.KICK]: `kick ${name}${why ? ` ${why}` : ""}`,
      [PlayerAction.BAN]: `ban ${name}${why ? ` ${why}` : ""}`,
      [PlayerAction.PARDON]: `pardon ${name}`,
      [PlayerAction.WHITELIST_ADD]: `whitelist add ${name}`,
      [PlayerAction.WHITELIST_REMOVE]: `whitelist remove ${name}`,
      [PlayerAction.OP]: `op ${name}`,
      [PlayerAction.DEOP]: `deop ${name}`,
    }[action];
    this.send(ctx.task.serverId, command, ctx.owner);
    return `sent: ${command}`;
  }

  private async waitStatus(serverId: string, status: string, timeoutSec: number): Promise<string> {
    const deadline = Date.now() + timeoutSec * 1000;
    while (Date.now() < deadline) {
      if (this.serversRepo.findById(serverId)?.status === status) return `server is ${status}`;
      await sleep(STATUS_POLL_MS);
    }
    throw new Error(`Server did not become ${status} in ${humanSeconds(timeoutSec)}`);
  }

  private async backup(
    task: IScheduledTask,
    name: string,
    description: string | undefined,
    owner: IUser,
  ): Promise<string> {
    const { backup, taskId } = this.backupCreator.create(
      {
        name: name.slice(0, 120),
        description,
        type: BackupType.FULL,
        serverId: task.serverId,
      },
      owner.id,
      "scheduler",
    );
    // The step reports the archive result, not just that it was queued
    const finished = await this.tasksService.waitFor(taskId);
    if (finished.status !== TaskStatus.SUCCESS) {
      throw new Error(finished.error?.message ?? "Backup failed");
    }
    return `backup ${backup.name} created`;
  }

  private async runTask(ctx: RunContext, taskId: string): Promise<string> {
    if (ctx.chain.includes(taskId)) throw new Error("A task can't run itself in a loop");
    if (ctx.chain.length >= MAX_CHAIN) throw new Error(`Tasks call each other at most ${MAX_CHAIN} deep`);
    const target = this.tasksRepo.findById(taskId);
    if (!target || target.serverId !== ctx.task.serverId) throw new Error("Task to run no longer exists");
    const run = await this.execute({
      task: target,
      trigger: ScheduledRunTrigger.TASK,
      reason: `task: ${ctx.task.name}`,
      vars: ctx.vars,
      recordSkipped: true,
      chain: ctx.chain,
    });
    if (!run) throw new Error(`"${target.name}" is already running`);
    if (run.status === ScheduledRunStatus.FAILED) {
      throw new Error(`"${target.name}" failed: ${run.error ?? ""}`);
    }
    return `"${target.name}" ${run.status === ScheduledRunStatus.SKIPPED ? "skipped" : "done"}`;
  }

  private notifyParams(task: IScheduledTask) {
    return {
      serverId: task.serverId,
      serverName: this.serversRepo.findById(task.serverId)?.name ?? task.serverId,
      taskId: task.id,
      taskName: task.name,
    };
  }

  private requireInstance(serverId: string) {
    const inst = this.instancesRegistry.getByServerId(serverId);
    if (!inst) throw new Error("Server instance is not registered");
    return inst;
  }
}

// {s} and {time} mean the time left here, not the clock
function countdownVars(vars: TemplateVars): TemplateVars {
  const rest = { ...vars };
  delete rest.s;
  delete rest.time;
  return rest;
}

function stripColors(text: string): string {
  return text.replace(/[&§][0-9a-fk-orx]/gi, "");
}
