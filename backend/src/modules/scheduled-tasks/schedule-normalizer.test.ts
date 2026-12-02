import { describe, expect, test } from "bun:test";
import { BadRequestException } from "@nestjs/common";
import {
  type IScheduledTask,
  IntervalUnit,
  PowerAction,
  ScheduleMode,
  type SchedulePayload,
  type SchedulerTrigger,
  ServerEventKind,
  SimpleScheduleKind,
  StepType,
  TriggerType,
} from "@shared/types/scheduler.types";
import {
  computeNextRun,
  isSpent,
  nextScheduleRun,
  validateCron,
  validateTimezone,
  validateTriggers,
} from "./schedule-normalizer";

const NOW = Date.parse("2026-10-25T12:00:00.000Z");

const scheduleTrigger = (
  schedule: SchedulePayload,
  id = "tr",
): SchedulerTrigger => ({ id, type: TriggerType.SCHEDULE, schedule });

const once = (isoDateTime: string, id = "tr") =>
  scheduleTrigger({ mode: ScheduleMode.ONCE, isoDateTime }, id);

const cron = (expression: string, id = "tr") =>
  scheduleTrigger({ mode: ScheduleMode.CRON, expression }, id);

function task(overrides: Partial<IScheduledTask> = {}): IScheduledTask {
  return {
    id: "t1",
    serverId: "s1",
    name: "nightly",
    enabled: true,
    timezone: null,
    triggers: [cron("0 3 * * *")],
    conditions: { match: "all", items: [] },
    steps: [{ id: "s", type: StepType.POWER, action: PowerAction.RESTART }],
    options: {},
    ownerId: "u1",
    createdAt: 0,
    updatedAt: 0,
    lastRunAt: null,
    lastRunStatus: null,
    lastRunError: null,
    ...overrides,
  };
}

const message = (fn: () => unknown) => {
  try {
    fn();
    return null;
  } catch (error) {
    return (error as Error).message;
  }
};

describe("validateCron and validateTimezone", () => {
  test("a broken cron is a bad request", () => {
    expect(message(() => validateCron("not a cron"))).toContain(
      "Invalid cron expression",
    );
    expect(message(() => validateCron("*/5 * * * *"))).toBeNull();
  });

  test("unknown timezones are rejected, empty means server time", () => {
    expect(message(() => validateTimezone("Mars/Base"))).toContain(
      "Unknown timezone",
    );
    expect(message(() => validateTimezone("Europe/Moscow"))).toBeNull();
    expect(message(() => validateTimezone(null))).toBeNull();
  });
});

describe("validateTriggers", () => {
  test("cron and simple schedules must turn into a valid cron", () => {
    expect(message(() => validateTriggers([cron("bad")], [], NOW))).toContain(
      "Invalid cron expression",
    );
    expect(
      message(() =>
        validateTriggers(
          [
            scheduleTrigger({
              mode: ScheduleMode.SIMPLE,
              kind: SimpleScheduleKind.INTERVAL,
              intervalValue: 15,
              intervalUnit: IntervalUnit.MINUTES,
            }),
          ],
          [],
          NOW,
        ),
      ),
    ).toBeNull();
  });

  test("a one time run needs a valid future date", () => {
    expect(
      message(() => validateTriggers([once("2026-10-26T00:00:00.000Z")], [], NOW)),
    ).toBeNull();
    expect(
      message(() => validateTriggers([once("2026-10-24T00:00:00.000Z")], [], NOW)),
    ).toContain("in the future");
    expect(message(() => validateTriggers([once("garbage")], [], NOW))).toContain(
      "invalid",
    );
  });

  test("a past one time date may stay when the trigger did not change", () => {
    const past = once("2026-10-24T00:00:00.000Z");
    expect(message(() => validateTriggers([past], [past], NOW))).toBeNull();
    // Same id but a new date is a change
    expect(
      message(() =>
        validateTriggers([past], [once("2026-10-23T00:00:00.000Z")], NOW),
      ),
    ).toContain("in the future");
  });

  test("a daily schedule without a time is a bad request", () => {
    expect(() =>
      validateTriggers(
        [scheduleTrigger({ mode: ScheduleMode.SIMPLE, kind: SimpleScheduleKind.DAILY })],
        [],
        NOW,
      ),
    ).toThrow(BadRequestException);
  });

  test("triggers other than schedules are not checked here", () => {
    expect(
      message(() =>
        validateTriggers(
          [{ id: "e", type: TriggerType.SERVER_EVENT, event: ServerEventKind.STARTED }],
          [],
          NOW,
        ),
      ),
    ).toBeNull();
  });
});

describe("nextScheduleRun", () => {
  test("a one time schedule fires once and only ahead", () => {
    const at = "2026-11-01T10:00:00.000Z";
    expect(nextScheduleRun({ mode: ScheduleMode.ONCE, isoDateTime: at }, null, NOW)).toBe(
      Date.parse(at),
    );
    expect(
      nextScheduleRun({ mode: ScheduleMode.ONCE, isoDateTime: at }, null, Date.parse(at) + 1),
    ).toBeNull();
  });

  test("a broken cron has no next run", () => {
    expect(nextScheduleRun({ mode: ScheduleMode.CRON, expression: "nope" }, null)).toBeNull();
  });
});

describe("computeNextRun", () => {
  test("is null for disabled tasks and event only tasks", () => {
    expect(computeNextRun(task({ enabled: false }))).toBeNull();
    expect(
      computeNextRun(
        task({
          triggers: [
            { id: "e", type: TriggerType.SERVER_EVENT, event: ServerEventKind.CRASHED },
          ],
        }),
      ),
    ).toBeNull();
  });

  test("is null for a past one time task", () => {
    expect(
      computeNextRun(task({ triggers: [once("2026-10-24T00:00:00.000Z")] }), NOW),
    ).toBeNull();
  });

  test("takes the earliest of several schedules", () => {
    const soon = "2026-10-25T13:00:00.000Z";
    const next = computeNextRun(
      task({ triggers: [once("2026-12-01T00:00:00.000Z", "a"), once(soon, "b")] }),
      NOW,
    );
    expect(next).toBe(Date.parse(soon));
  });

  test("returns the next cron fire", () => {
    expect(computeNextRun(task())).toBeGreaterThan(Date.now());
  });
});

describe("isSpent", () => {
  test("only when every trigger is a passed one time date", () => {
    const past = once("2026-10-24T00:00:00.000Z", "a");
    const future = once("2026-10-26T00:00:00.000Z", "b");
    expect(isSpent(task({ triggers: [past] }), NOW)).toBe(true);
    expect(isSpent(task({ triggers: [past, future] }), NOW)).toBe(false);
    expect(isSpent(task({ triggers: [past, cron("0 3 * * *", "c")] }), NOW)).toBe(false);
    // A task with no triggers is run by hand or by another task
    expect(isSpent(task({ triggers: [] }), NOW)).toBe(false);
  });
});
