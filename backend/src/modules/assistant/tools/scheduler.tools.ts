import { ScheduledTasksService } from "@/modules/scheduled-tasks/scheduled-tasks.service";
import { Injectable } from "@nestjs/common";
import { AuditAction, AuditCategory } from "@shared/types/audit.types";
import {
  PowerAction,
  ScheduleMode,
  type ScheduledTaskInput,
  type SchedulerStep,
  StepType,
  TriggerType,
} from "@shared/types/scheduler.types";
import { randomUUID } from "crypto";
import { AccessArea } from "@shared/access/areas";
import { z } from "zod";
import { json, serverArgs, text } from "./tool-args";
import { type AssistantTool, type ToolGroup, defineTool } from "./tool.types";

const POWER = {
  start: PowerAction.START,
  stop: PowerAction.STOP,
  restart: PowerAction.RESTART,
} as const;

const shortId = () => randomUUID().slice(0, 8);

const createArgs = serverArgs({
  name: z.string().min(1).max(120),
  cron: z
    .string()
    .max(120)
    .optional()
    .describe("Cron expression for repeating tasks, like 0 4 * * *"),
  runAt: z
    .string()
    .datetime({ offset: true })
    .optional()
    .describe("ISO date time for a one time task"),
  timezone: z.string().max(64).optional().describe("IANA timezone"),
  action: z.enum(["start", "stop", "restart", "command", "backup"]),
  command: z.string().max(1000).optional().describe("For the command action"),
})
  .refine((a) => (a.cron === undefined) !== (a.runAt === undefined), {
    message: "Pass either cron or runAt",
  })
  .refine((a) => a.action !== "command" || !!a.command?.trim(), {
    message: "The command action needs a command",
  });

type CreateArgs = z.infer<typeof createArgs>;

@Injectable()
export class SchedulerTools implements ToolGroup {
  constructor(private readonly scheduler: ScheduledTasksService) {}

  tools(): AssistantTool[] {
    return [this.listTasks(), this.createTask()];
  }

  private listTasks() {
    return defineTool({
      name: "list_scheduled_tasks",
      description: "Scheduled tasks of a server",
      kind: "read",
      access: [AccessArea.SCHEDULER, "read"],
      serverScoped: true,
      args: serverArgs({}),
      run: (_ctx, { serverId }) =>
        Promise.resolve(
          json(
            this.scheduler.findByServerId(serverId).map((t) => ({
              name: t.name,
              enabled: t.enabled,
              triggers: t.triggers,
              conditions: t.conditions.items.length ? t.conditions : undefined,
              steps: t.steps,
              nextRunAt: t.nextRunAt
                ? new Date(t.nextRunAt).toISOString()
                : null,
              lastRunStatus: t.lastRunStatus,
              lastRunError: t.lastRunError,
            })),
          ),
        ),
    });
  }

  private createTask() {
    return defineTool<CreateArgs>({
      name: "create_scheduled_task",
      description:
        "Schedule a start, stop, restart, console command or backup of a server",
      kind: "write",
      access: [AccessArea.SCHEDULER, "write"],
      serverScoped: true,
      args: createArgs,
      preview: (_ctx, args) =>
        Promise.resolve({
          type: "summary",
          title: `Scheduled task "${args.name}"`,
          lines: [
            args.cron ? `cron: ${args.cron}` : `once: ${args.runAt}`,
            `action: ${args.action}${args.command ? ` ${args.command}` : ""}`,
            ...(args.timezone ? [`timezone: ${args.timezone}`] : []),
          ],
        }),
      run: ({ user }, args) => {
        const task = this.scheduler.create(args.serverId, toInput(args), user);
        const next = task.nextRunAt
          ? new Date(task.nextRunAt).toISOString()
          : "none";
        return Promise.resolve(text(`Created, next run ${next}`));
      },
      audit: ({ name }) => ({
        action: AuditAction.SCHEDULED_TASK_CREATE,
        category: AuditCategory.SERVER,
        resourceName: name,
      }),
    });
  }
}

function toInput(args: CreateArgs): ScheduledTaskInput {
  const step: SchedulerStep =
    args.action === "command"
      ? { id: shortId(), type: StepType.COMMAND, command: args.command!.trim() }
      : args.action === "backup"
        ? { id: shortId(), type: StepType.BACKUP, nameTemplate: "scheduled-{stamp}" }
        : { id: shortId(), type: StepType.POWER, action: POWER[args.action] };
  return {
    name: args.name,
    enabled: true,
    timezone: args.timezone,
    triggers: [
      {
        id: shortId(),
        type: TriggerType.SCHEDULE,
        schedule: args.cron
          ? { mode: ScheduleMode.CRON, expression: args.cron }
          : { mode: ScheduleMode.ONCE, isoDateTime: args.runAt! },
      },
    ],
    steps: [step],
  };
}
