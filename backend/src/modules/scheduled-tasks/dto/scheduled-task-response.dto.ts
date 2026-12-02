import { ApiProperty } from "@nestjs/swagger";
import {
  type ConditionSet,
  type IRunLog,
  type IScheduledTask,
  type IScheduledTaskRun,
  ScheduledRunStatus,
  ScheduledRunTrigger,
  type SchedulerStep,
  type SchedulerTaskOptions,
  type SchedulerTrigger,
} from "@shared/types/scheduler.types";

/** A scheduled task as returned to the panel (with computed nextRunAt) */
export class ScheduledTaskEntity implements IScheduledTask {
  @ApiProperty({ description: "Task id" })
  id: string;

  @ApiProperty({ description: "Target server id" })
  serverId: string;

  @ApiProperty({ description: "Display name" })
  name: string;

  @ApiProperty({ description: "Whether the task is enabled" })
  enabled: boolean;

  @ApiProperty({ nullable: true, description: "IANA timezone" })
  timezone: string | null;

  @ApiProperty({
    type: "array",
    items: { type: "object", additionalProperties: true },
    description: "When the task runs",
  })
  triggers: SchedulerTrigger[];

  @ApiProperty({
    type: "object",
    additionalProperties: true,
    description: "Checks every run has to pass",
  })
  conditions: ConditionSet;

  @ApiProperty({
    type: "array",
    items: { type: "object", additionalProperties: true },
    description: "What the task does",
  })
  steps: SchedulerStep[];

  @ApiProperty({
    type: "object",
    additionalProperties: true,
    description: "Cooldown and failure alerts",
  })
  options: SchedulerTaskOptions;

  @ApiProperty({ description: "Owner user id" })
  ownerId: string;

  @ApiProperty({ description: "Creation timestamp (ms epoch)" })
  createdAt: number;

  @ApiProperty({ description: "Last update timestamp (ms epoch)" })
  updatedAt: number;

  @ApiProperty({ nullable: true, description: "Last run timestamp (ms epoch)" })
  lastRunAt: number | null;

  @ApiProperty({
    enum: ScheduledRunStatus,
    nullable: true,
    description: "Last run status",
  })
  lastRunStatus: ScheduledRunStatus | null;

  @ApiProperty({ nullable: true, description: "Last run error message" })
  lastRunError: string | null;

  @ApiProperty({
    required: false,
    nullable: true,
    description: "Computed next run timestamp (ms epoch)",
  })
  nextRunAt?: number | null;
}

/** A historical run of a scheduled task */
export class ScheduledTaskRunEntity implements IScheduledTaskRun {
  @ApiProperty({ description: "Run id" })
  id: string;

  @ApiProperty({ description: "Owning task id" })
  taskId: string;

  @ApiProperty({ description: "Target server id" })
  serverId: string;

  @ApiProperty({ description: "Start timestamp (ms epoch)" })
  startedAt: number;

  @ApiProperty({ nullable: true, description: "Finish timestamp (ms epoch)" })
  finishedAt: number | null;

  @ApiProperty({ nullable: true, description: "Duration in milliseconds" })
  durationMs: number | null;

  @ApiProperty({ enum: ScheduledRunStatus, description: "Run status" })
  status: ScheduledRunStatus;

  @ApiProperty({
    enum: ScheduledRunTrigger,
    description: "What triggered the run",
  })
  triggeredBy: ScheduledRunTrigger;

  @ApiProperty({ nullable: true, description: "Run output" })
  output: string | null;

  @ApiProperty({ nullable: true, description: "Run error message" })
  error: string | null;

  @ApiProperty({
    nullable: true,
    type: "object",
    additionalProperties: true,
    description: "Why it ran and what every step did",
  })
  log: IRunLog | null;
}

/** Paginated list of scheduled task runs */
export class ScheduledTaskRunsPageDto {
  @ApiProperty({
    type: [ScheduledTaskRunEntity],
    description: "Runs for the page",
  })
  items: ScheduledTaskRunEntity[];

  @ApiProperty({ description: "Total runs matching the filter" })
  total: number;
}

/** Preview of the next fire times for a cron expression */
export class CronPreviewResponseDto {
  @ApiProperty({
    type: [Number],
    description: "Next run timestamps (ms epoch)",
  })
  nextRuns: number[];
}
