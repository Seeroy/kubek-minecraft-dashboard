import { getErrorMessage } from "@/core/utils/error";
import { scheduleCron, scheduleRunAt } from "@/core/utils/schedule";
import { BadRequestException } from "@nestjs/common";
import {
  type IScheduledTask,
  ScheduleMode,
  type SchedulePayload,
  type ScheduleTrigger,
  type SchedulerTrigger,
  SimpleScheduleKind,
  TriggerType,
} from "@shared/types/scheduler.types";
import { CronJob } from "cron";

/** 400 if cron can't parse it */
export function validateCron(expression: string): void {
  try {
    // Construct a job to validate, never start it
    new CronJob(expression, () => undefined, null, false);
  } catch (e: unknown) {
    throw new BadRequestException(
      `Invalid cron expression: ${getErrorMessage(e)}`,
    );
  }
}

export function validateTimezone(timezone: string | null | undefined): void {
  if (!timezone) return;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
  } catch {
    throw new BadRequestException(`Unknown timezone ${timezone}`);
  }
}

export function scheduleTriggers(triggers: SchedulerTrigger[]): ScheduleTrigger[] {
  return triggers.filter((t): t is ScheduleTrigger => t.type === TriggerType.SCHEDULE);
}

/** Cron must parse, a new one time date must be ahead */
export function validateTriggers(
  triggers: SchedulerTrigger[],
  existing: SchedulerTrigger[] = [],
  now: number = Date.now(),
): void {
  for (const trigger of scheduleTriggers(triggers)) {
    const schedule = trigger.schedule;
    if (schedule.mode === ScheduleMode.ONCE) {
      const ts = Date.parse(schedule.isoDateTime);
      if (Number.isNaN(ts)) throw new BadRequestException("isoDateTime is invalid");
      const before = existing.find((t) => t.id === trigger.id);
      const unchanged =
        before?.type === TriggerType.SCHEDULE &&
        before.schedule.mode === ScheduleMode.ONCE &&
        before.schedule.isoDateTime === schedule.isoDateTime;
      if (ts <= now && !unchanged) {
        throw new BadRequestException("A one time run must be in the future");
      }
      continue;
    }
    if (schedule.mode === ScheduleMode.SIMPLE) {
      const interval = schedule.kind === SimpleScheduleKind.INTERVAL;
      if (interval && (!schedule.intervalValue || !schedule.intervalUnit)) {
        throw new BadRequestException("An interval needs a value and a unit");
      }
      if (!interval && !schedule.time) {
        throw new BadRequestException("A daily or weekly schedule needs a time");
      }
    }
    const cron = scheduleCron(schedule);
    if (!cron) throw new BadRequestException("Unsupported schedule");
    validateCron(cron);
  }
}

/** Next fire time of one schedule, null if past or broken */
export function nextScheduleRun(
  schedule: SchedulePayload,
  timezone: string | null,
  now: number = Date.now(),
): number | null {
  if (schedule.mode === ScheduleMode.ONCE) {
    const at = scheduleRunAt(schedule);
    return at && at > now ? at : null;
  }
  const cron = scheduleCron(schedule);
  if (!cron) return null;
  try {
    const job = new CronJob(cron, () => undefined, null, false, timezone || undefined);
    return job.nextDate().toJSDate().getTime();
  } catch {
    return null;
  }
}

/** Earliest schedule of the task for the UI, null if off or event only */
export function computeNextRun(
  task: IScheduledTask,
  now: number = Date.now(),
): number | null {
  if (!task.enabled) return null;
  let next: number | null = null;
  for (const trigger of scheduleTriggers(task.triggers)) {
    const at = nextScheduleRun(trigger.schedule, task.timezone, now);
    if (at !== null && (next === null || at < next)) next = at;
  }
  return next;
}

/** A task whose only triggers are one time dates that passed has nothing left to do */
export function isSpent(task: IScheduledTask, now: number = Date.now()): boolean {
  if (task.triggers.length === 0) return false;
  return task.triggers.every(
    (t) =>
      t.type === TriggerType.SCHEDULE &&
      t.schedule.mode === ScheduleMode.ONCE &&
      (scheduleRunAt(t.schedule) ?? 0) <= now,
  );
}
