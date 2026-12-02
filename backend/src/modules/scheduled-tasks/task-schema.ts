import { BadRequestException } from "@nestjs/common";
import { ServerStatus } from "@shared/types/server/server.types";
import {
  CompareOp,
  ConditionType,
  IntervalUnit,
  MetricKind,
  PlayerAction,
  PlayerEventKind,
  PowerAction,
  ScheduleMode,
  type ScheduledTaskInput,
  ServerEventKind,
  SimpleScheduleKind,
  StepType,
  type SchedulerStep,
  TextOp,
  TriggerType,
} from "@shared/types/scheduler.types";
import { z } from "zod";

export const MAX_TRIGGERS = 10;
export const MAX_STEPS = 60;
export const MAX_DEPTH = 3;
const MAX_CHECKS = 20;

const id = z.string().min(1).max(64);
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "time must be HH:mm");
const weekdays = z.array(z.number().int().min(0).max(6)).max(7);
const status = z.enum(Object.values(ServerStatus) as [string, ...string[]]);
const text = (max: number) => z.string().trim().min(1).max(max);
const httpUrl = z
  .string()
  .max(2048)
  .refine((v) => /^https?:\/\//i.test(v) && URL.canParse(v), "must be an http(s) URL");

const regex = z
  .string()
  .min(1)
  .max(500)
  .refine((v) => {
    try {
      new RegExp(v, "i");
      return true;
    } catch {
      return false;
    }
  }, "invalid regular expression");

const schedule = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal(ScheduleMode.SIMPLE),
    kind: z.enum(SimpleScheduleKind),
    intervalValue: z.number().int().min(1).max(1440).optional(),
    intervalUnit: z.enum(IntervalUnit).optional(),
    time: hhmm.optional(),
    weekdays: weekdays.optional(),
  }),
  z.object({ mode: z.literal(ScheduleMode.CRON), expression: z.string().min(1).max(120) }),
  z.object({ mode: z.literal(ScheduleMode.ONCE), isoDateTime: z.string().min(1).max(64) }),
]);

const trigger = z.discriminatedUnion("type", [
  z.object({ id, type: z.literal(TriggerType.SCHEDULE), schedule }),
  z.object({
    id,
    type: z.literal(TriggerType.SERVER_EVENT),
    event: z.enum(ServerEventKind),
  }),
  z.object({
    id,
    type: z.literal(TriggerType.PLAYER_EVENT),
    event: z.enum(PlayerEventKind),
    players: z.array(z.string().trim().min(1).max(32)).max(50).optional(),
    pattern: regex.optional(),
  }),
  z.object({ id, type: z.literal(TriggerType.CONSOLE), pattern: regex }),
  z.object({
    id,
    type: z.literal(TriggerType.THRESHOLD),
    metric: z.enum(MetricKind),
    op: z.enum(CompareOp),
    value: z.number().finite(),
    forSec: z.number().int().min(0).max(24 * 3600),
  }),
]);

const check = z.discriminatedUnion("type", [
  z.object({
    type: z.literal(ConditionType.SERVER_STATUS),
    status,
    not: z.boolean().optional(),
  }),
  z.object({
    type: z.literal(ConditionType.METRIC),
    metric: z.enum(MetricKind),
    op: z.enum(CompareOp),
    value: z.number().finite(),
  }),
  z.object({
    type: z.literal(ConditionType.PLAYER_ONLINE),
    player: text(64),
    not: z.boolean().optional(),
  }),
  z.object({
    type: z.literal(ConditionType.TIME_WINDOW),
    from: hhmm,
    to: hhmm,
    weekdays: weekdays.optional(),
    not: z.boolean().optional(),
  }),
  z.object({
    type: z.literal(ConditionType.VARIABLE),
    variable: z.string().regex(/^[a-zA-Z0-9]{1,32}$/, "invalid variable name"),
    op: z.enum(TextOp),
    value: z.string().max(500),
  }),
  z.object({ type: z.literal(ConditionType.COMPANION), not: z.boolean().optional() }),
]);

const match = z.enum(["all", "any"]);

const group = z.object({
  type: z.literal(ConditionType.GROUP),
  match,
  checks: z.array(check).min(1).max(MAX_CHECKS),
});

export const conditionSetSchema = z.object({
  match,
  items: z
    .array(z.union([group, check]))
    .max(MAX_CHECKS),
});

const base = { id, continueOnError: z.boolean().optional() };

// Branches nest, the depth and total size are checked after parsing
const step: z.ZodType<SchedulerStep> = z.lazy(() =>
  z.discriminatedUnion("type", [
    z.object({ ...base, type: z.literal(StepType.POWER), action: z.enum(PowerAction) }),
    z.object({ ...base, type: z.literal(StepType.COMMAND), command: text(4000) }),
    z.object({
      ...base,
      type: z.literal(StepType.MESSAGE),
      text: text(1000),
      display: z.enum(["chat", "title"]),
    }),
    z.object({
      ...base,
      type: z.literal(StepType.COUNTDOWN),
      seconds: z.number().int().min(1).max(3600),
      message: z.string().max(256),
    }),
    z.object({
      ...base,
      type: z.literal(StepType.PLAYER),
      action: z.enum(PlayerAction),
      player: text(64),
      reason: z.string().max(256).optional(),
    }),
    z.object({
      ...base,
      type: z.literal(StepType.WAIT),
      seconds: z.number().int().min(1).max(6 * 3600),
    }),
    z.object({
      ...base,
      type: z.literal(StepType.WAIT_STATUS),
      status,
      timeoutSec: z.number().int().min(5).max(3600),
    }),
    z.object({
      ...base,
      type: z.literal(StepType.BACKUP),
      nameTemplate: z
        .string()
        .min(1)
        .max(120)
        .regex(/^[a-zA-Z0-9._\-\s{}]+$/, "backup name template contains invalid characters"),
      description: z.string().max(500).optional(),
    }),
    z.object({
      ...base,
      type: z.literal(StepType.CONDITION),
      conditions: conditionSetSchema,
      then: z.array(step),
      else: z.array(step),
    }),
    z.object({ ...base, type: z.literal(StepType.RUN_TASK), taskId: id }),
    z.object({ ...base, type: z.literal(StepType.EXIT) }),
    z.object({
      ...base,
      type: z.literal(StepType.NOTIFY),
      text: text(2000),
      recipients: z.enum(["owner", "server", "users"]),
      userIds: z.array(id).max(100).optional(),
      channels: z.array(z.enum(["inbox", "telegram"])).min(1).max(2),
    }),
    z.object({
      ...base,
      type: z.literal(StepType.TELEGRAM),
      chatId: z.string().trim().regex(/^(-?\d{1,20}|@[A-Za-z0-9_]{4,64})$/, "chat id is a number or @channel"),
      text: text(4000),
      botToken: z
        .string()
        .trim()
        .regex(/^\d+:[A-Za-z0-9_-]{20,}$/, "invalid bot token")
        .optional()
        .or(z.literal("")),
    }),
    z.object({
      ...base,
      type: z.literal(StepType.DISCORD),
      webhookUrl: httpUrl,
      text: text(2000),
      username: z.string().max(80).optional(),
    }),
    z.object({
      ...base,
      type: z.literal(StepType.WEBHOOK),
      url: httpUrl,
      method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
      headers: z.record(z.string().max(256), z.string().max(4096)).optional(),
      body: z.string().max(16 * 1024).optional(),
    }),
  ]),
) as z.ZodType<SchedulerStep>;

export const taskInputSchema = z.object({
  name: text(120),
  enabled: z.boolean(),
  timezone: z.string().max(64).nullish(),
  triggers: z.array(trigger).max(MAX_TRIGGERS),
  conditions: conditionSetSchema.optional(),
  steps: z.array(step).min(1),
  options: z
    .object({
      cooldownSec: z.number().int().min(0).max(7 * 24 * 3600).optional(),
      notifyOnFailure: z.boolean().optional(),
    })
    .optional(),
});

/** Every step of the tree with its depth, branches included */
export function* walkSteps(
  steps: SchedulerStep[],
  depth = 0,
): Generator<{ step: SchedulerStep; depth: number }> {
  for (const s of steps) {
    yield { step: s, depth };
    if (s.type === StepType.CONDITION) {
      yield* walkSteps(s.then, depth + 1);
      yield* walkSteps(s.else, depth + 1);
    }
  }
}

/** 400 with the first problem, or the parsed input */
export function parseTaskInput(input: unknown): ScheduledTaskInput {
  const parsed = taskInputSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue.path.join(".");
    throw new BadRequestException(path ? `${path}: ${issue.message}` : issue.message);
  }
  const value = parsed.data as ScheduledTaskInput;

  let total = 0;
  const ids = new Set<string>();
  for (const { step: s, depth } of walkSteps(value.steps)) {
    total++;
    if (depth >= MAX_DEPTH) {
      throw new BadRequestException(`Conditions nest at most ${MAX_DEPTH} levels deep`);
    }
    if (ids.has(s.id)) throw new BadRequestException(`Duplicate step id ${s.id}`);
    ids.add(s.id);
  }
  if (total > MAX_STEPS) {
    throw new BadRequestException(`A task has at most ${MAX_STEPS} steps`);
  }
  return value;
}
