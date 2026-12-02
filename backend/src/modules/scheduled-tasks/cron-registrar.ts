import { scheduleCron, scheduleRunAt } from "@/core/utils/schedule";
import { Injectable } from "@nestjs/common";
import { SchedulerRegistry } from "@nestjs/schedule";
import {
  type IScheduledTask,
  ScheduleMode,
  ScheduledRunTrigger,
  type ScheduleTrigger,
} from "@shared/types/scheduler.types";
import { CronJob } from "cron";
import { scheduleTriggers } from "./schedule-normalizer";

const JOB_PREFIX = "scheduled-task:";

export interface CronHandlers {
  fire: (task: IScheduledTask, trigger: ScheduledRunTrigger) => void;
  /** A one time trigger fired, its job is gone */
  onceFired: (task: IScheduledTask) => void;
}

/** One cron job per schedule trigger of an enabled task */
@Injectable()
export class CronRegistrar {
  constructor(private readonly schedulerRegistry: SchedulerRegistry) {}

  register(task: IScheduledTask, handlers: CronHandlers): void {
    for (const trigger of scheduleTriggers(task.triggers)) {
      this.registerTrigger(task, trigger, handlers);
    }
  }

  unregister(taskId: string): void {
    const prefix = `${JOB_PREFIX}${taskId}:`;
    for (const name of Array.from(this.schedulerRegistry.getCronJobs().keys())) {
      if (name.startsWith(prefix)) this.remove(name);
    }
  }

  unregisterAll(): void {
    for (const name of Array.from(this.schedulerRegistry.getCronJobs().keys())) {
      if (name.startsWith(JOB_PREFIX)) this.remove(name);
    }
  }

  private registerTrigger(
    task: IScheduledTask,
    trigger: ScheduleTrigger,
    handlers: CronHandlers,
  ): void {
    const name = `${JOB_PREFIX}${task.id}:${trigger.id}`;
    const timezone = task.timezone || undefined;

    if (trigger.schedule.mode === ScheduleMode.ONCE) {
      const at = scheduleRunAt(trigger.schedule);
      // Missed while the panel was down, ignored
      if (!at || at <= Date.now()) return;
      const job = new CronJob(
        new Date(at),
        () => {
          handlers.fire(task, ScheduledRunTrigger.ONCE);
          this.remove(name);
          handlers.onceFired(task);
        },
        null,
        false,
        timezone,
      );
      this.add(name, job);
      return;
    }

    const cron = scheduleCron(trigger.schedule);
    if (!cron) return;
    const job = new CronJob(
      cron,
      () => handlers.fire(task, ScheduledRunTrigger.CRON),
      null,
      false,
      timezone,
    );
    this.add(name, job);
  }

  private add(name: string, job: CronJob): void {
    this.remove(name);
    this.schedulerRegistry.addCronJob(name, job);
    job.start();
  }

  private remove(name: string): void {
    try {
      this.schedulerRegistry.deleteCronJob(name);
    } catch {
      // Not registered
    }
  }
}
