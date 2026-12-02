import { getErrorMessage } from "@/core/utils/error";
import { ScheduledTaskRunsRepository } from "@/modules/database/repositories/scheduled-task-runs.repository";
import { ScheduledTasksRepository } from "@/modules/database/repositories/scheduled-tasks.repository";
import { ServersRepository } from "@/modules/database/repositories/servers.repository";
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from "@nestjs/common";
import {
  type IScheduledTask,
  type IScheduledTaskRun,
  ScheduledRunStatus,
  ScheduledRunTrigger,
  StepType,
} from "@shared/types/scheduler.types";
import type { IUser } from "@shared/types/user.types";
import { CronJob } from "cron";
import { assertCanRunSteps } from "./action-access";
import { type CronHandlers, CronRegistrar } from "./cron-registrar";
import { PreviewCronDto } from "./dto/scheduled-task.dto";
import { EMPTY_CONDITIONS } from "./engine/conditions";
import { type TriggerFire, TriggerEngine } from "./engine/trigger-engine";
import {
  computeNextRun,
  isSpent,
  validateTimezone,
  validateTriggers,
} from "./schedule-normalizer";
import { ScheduledTaskExecutor } from "./scheduled-task-executor";
import { parseTaskInput, walkSteps } from "./task-schema";

@Injectable()
export class ScheduledTasksService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(ScheduledTasksService.name);

  // Jobs hold the task they were registered with, a run reads the fresh row
  private readonly cronHandlers: CronHandlers = {
    fire: (task, trigger) => {
      const fresh = this.tasksRepo.findById(task.id);
      if (!fresh?.enabled) return;
      if (this.inCooldown(fresh)) return;
      this.detach(
        this.executor.execute({ task: fresh, trigger, recordSkipped: true }),
        task.id,
      );
    },
    onceFired: (task) => {
      const fresh = this.tasksRepo.findById(task.id);
      if (fresh && isSpent(fresh)) {
        const updated = this.tasksRepo.update(task.id, { enabled: false });
        if (updated) this.engine.sync(updated);
      }
    },
  };

  constructor(
    private readonly tasksRepo: ScheduledTasksRepository,
    private readonly runsRepo: ScheduledTaskRunsRepository,
    private readonly serversRepo: ServersRepository,
    private readonly executor: ScheduledTaskExecutor,
    private readonly cron: CronRegistrar,
    private readonly engine: TriggerEngine,
  ) {}

  onApplicationBootstrap() {
    const interrupted = this.runsRepo.failRunning("Interrupted by a panel restart");
    if (interrupted) this.logger.warn(`Marked ${interrupted} interrupted run(s) as failed`);

    this.engine.start({
      fire: (fire) => this.onTrigger(fire),
      powerTouchedAt: (taskId) => this.executor.powerTouchedAt.get(taskId),
    });

    const enabled = this.tasksRepo.findEnabled();
    for (const task of enabled) {
      try {
        this.cron.register(task, this.cronHandlers);
        this.engine.sync(task);
      } catch (e: unknown) {
        this.logger.error(
          `Failed to register scheduled task ${task.id}: ${getErrorMessage(e)}`,
        );
      }
    }
    this.logger.log(`Registered ${enabled.length} scheduled task(s)`);
  }

  onModuleDestroy() {
    this.cron.unregisterAll();
  }

  ///
  /// Public API
  ///

  findByServerId(serverId: string): IScheduledTask[] {
    return this.tasksRepo
      .findByServerId(serverId)
      .map((t) => this.withNextRun(t));
  }

  findById(id: string): IScheduledTask {
    const task = this.tasksRepo.findById(id);
    if (!task) throw new NotFoundException("Scheduled task not found");
    return this.withNextRun(task);
  }

  create(serverId: string, body: unknown, user: IUser): IScheduledTask {
    const server = this.serversRepo.findById(serverId);
    if (!server) throw new NotFoundException("Server not found");

    const input = parseTaskInput(body);
    validateTimezone(input.timezone);
    validateTriggers(input.triggers);
    this.assertLinks(serverId, input.steps, null);
    assertCanRunSteps(user, input.steps, serverId);

    const created = this.tasksRepo.create({
      serverId,
      name: input.name,
      enabled: input.enabled,
      timezone: input.timezone || null,
      triggers: input.triggers,
      conditions: input.conditions ?? EMPTY_CONDITIONS,
      steps: input.steps,
      options: input.options ?? {},
      ownerId: user.id,
    });
    this.activate(created);
    return this.withNextRun(created);
  }

  /** Full replace of what the editor sends, the editor always sends everything */
  update(id: string, body: unknown, user: IUser): IScheduledTask {
    const existing = this.tasksRepo.findById(id);
    if (!existing) throw new NotFoundException("Scheduled task not found");

    const input = parseTaskInput(body);
    validateTimezone(input.timezone);
    validateTriggers(input.triggers, existing.triggers);
    this.assertLinks(existing.serverId, input.steps, id);
    assertCanRunSteps(user, input.steps, existing.serverId);

    const updated = this.tasksRepo.update(id, {
      name: input.name,
      enabled: input.enabled,
      timezone: input.timezone || null,
      triggers: input.triggers,
      conditions: input.conditions ?? EMPTY_CONDITIONS,
      steps: input.steps,
      options: input.options ?? {},
    });
    if (!updated) throw new NotFoundException("Scheduled task not found");
    this.activate(updated);
    return this.withNextRun(updated);
  }

  delete(id: string): void {
    const existing = this.tasksRepo.findById(id);
    if (!existing) throw new NotFoundException("Scheduled task not found");
    this.cron.unregister(id);
    this.engine.forget(id);
    this.tasksRepo.delete(id);
  }

  toggle(id: string): IScheduledTask {
    const existing = this.tasksRepo.findById(id);
    if (!existing) throw new NotFoundException("Scheduled task not found");
    const updated = this.tasksRepo.update(id, { enabled: !existing.enabled })!;
    this.activate(updated);
    return this.withNextRun(updated);
  }

  // Answers once the run starts, a countdown can take minutes
  runNow(id: string): Promise<IScheduledTaskRun> {
    const task = this.tasksRepo.findById(id);
    if (!task) throw new NotFoundException("Scheduled task not found");
    return new Promise((resolve, reject) => {
      this.executor
        .execute({
          task,
          trigger: ScheduledRunTrigger.MANUAL,
          skipConditions: true,
          recordSkipped: true,
          onStart: resolve,
        })
        .then((run) => {
          if (run) resolve(run);
          else reject(new BadRequestException("The task is already running"));
        })
        .catch((e: unknown) => {
          reject(e);
          this.logger.error(`Task ${id} manual run failed: ${getErrorMessage(e)}`);
        });
    });
  }

  ///
  /// Runs / history
  ///

  listRuns(
    serverId: string,
    opts: {
      taskId?: string;
      status?: ScheduledRunStatus;
      limit?: number;
      offset?: number;
    },
  ) {
    return {
      items: this.runsRepo.findByServerId(serverId, opts),
      total: this.runsRepo.countByServerId(serverId, opts),
    };
  }

  listTaskRuns(
    taskId: string,
    opts: { limit?: number; offset?: number },
  ): IScheduledTaskRun[] {
    return this.runsRepo.findByTaskId(taskId, opts);
  }

  ///
  /// Cron preview
  ///

  previewCron(dto: PreviewCronDto): { nextRuns: number[] } {
    try {
      const job = new CronJob(
        dto.expression,
        () => undefined,
        null,
        false,
        dto.timezone || undefined,
      );
      const dates = job.nextDates(5);
      return { nextRuns: dates.map((d) => d.toJSDate().getTime()) };
    } catch (e: unknown) {
      throw new BadRequestException(
        `Invalid cron expression: ${getErrorMessage(e)}`,
      );
    }
  }

  private onTrigger({ task, reason, vars }: TriggerFire): void {
    const fresh = this.tasksRepo.findById(task.id);
    if (!fresh?.enabled || this.executor.isRunning(task.id)) return;
    if (this.inCooldown(fresh)) return;
    this.detach(
      this.executor.execute({
        task: fresh,
        trigger: ScheduledRunTrigger.EVENT,
        reason,
        vars,
        recordSkipped: false,
      }),
      task.id,
    );
  }

  private inCooldown(task: IScheduledTask): boolean {
    const cooldown = task.options.cooldownSec;
    return (
      !!cooldown &&
      task.lastRunAt !== null &&
      task.lastRunStatus !== ScheduledRunStatus.SKIPPED &&
      Date.now() - task.lastRunAt < cooldown * 1000
    );
  }

  private activate(task: IScheduledTask): void {
    this.cron.unregister(task.id);
    if (task.enabled) this.cron.register(task, this.cronHandlers);
    this.engine.sync(task);
  }

  /** run_task steps point at another task of the same server */
  private assertLinks(serverId: string, steps: IScheduledTask["steps"], selfId: string | null): void {
    for (const { step } of walkSteps(steps)) {
      if (step.type !== StepType.RUN_TASK) continue;
      if (step.taskId === selfId) throw new BadRequestException("A task can't run itself");
      const target = this.tasksRepo.findById(step.taskId);
      if (!target || target.serverId !== serverId) {
        throw new BadRequestException("Task to run is not found on this server");
      }
    }
  }

  private detach(run: Promise<unknown>, taskId: string): void {
    run.catch((e) =>
      this.logger.error(`Task ${taskId} firing failed: ${getErrorMessage(e)}`),
    );
  }

  private withNextRun(task: IScheduledTask): IScheduledTask {
    return { ...task, nextRunAt: computeNextRun(task) };
  }
}
