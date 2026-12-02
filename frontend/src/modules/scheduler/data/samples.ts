import { PowerAction, ScheduleMode, ScheduledRunStatus, ScheduledRunTrigger, SimpleScheduleKind, StepType, TriggerType, type IScheduledTask, type IScheduledTaskRun, type SchedulerStep } from "@shared/types/scheduler.types";

const task = (i: number, name: string, step: SchedulerStep): IScheduledTask => ({
  id: `sample-${i}`,
  serverId: "sample",
  name,
  enabled: true,
  timezone: null,
  triggers: [{ id: "t", type: TriggerType.SCHEDULE, schedule: { mode: ScheduleMode.SIMPLE, kind: SimpleScheduleKind.DAILY, time: "04:00" } }],
  conditions: { match: "all", items: [] },
  steps: [step],
  options: {},
  ownerId: "sample",
  createdAt: 0,
  updatedAt: 0,
  lastRunAt: 0,
  lastRunStatus: ScheduledRunStatus.SUCCESS,
  lastRunError: null,
  nextRunAt: 0,
});

// Placeholder rows behind the skeleton while the real list loads
export const SAMPLE_TASKS: IScheduledTask[] = [
  task(1, "Nightly restart", { id: "s1", type: StepType.POWER, action: PowerAction.RESTART }),
  task(2, "Backup", { id: "s2", type: StepType.BACKUP, nameTemplate: "auto-{stamp}" }),
  task(3, "Announcement", { id: "s3", type: StepType.COMMAND, command: "say Hello" }),
];

export const SAMPLE_RUNS: IScheduledTaskRun[] = [1, 2, 3, 4].map((i) => ({
  id: `sample-run-${i}`,
  taskId: `sample-${i}`,
  serverId: "sample",
  startedAt: 0,
  finishedAt: 0,
  durationMs: 1200,
  status: ScheduledRunStatus.SUCCESS,
  triggeredBy: ScheduledRunTrigger.CRON,
  output: null,
  error: null,
  log: null,
}));
