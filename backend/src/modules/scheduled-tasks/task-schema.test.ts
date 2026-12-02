import { describe, expect, test } from "bun:test";
import { BadRequestException } from "@nestjs/common";
import {
  CompareOp,
  ConditionType,
  MetricKind,
  PlayerEventKind,
  PowerAction,
  ScheduleMode,
  type SchedulerStep,
  StepType,
  TriggerType,
} from "@shared/types/scheduler.types";
import { MAX_STEPS, parseTaskInput, walkSteps } from "./task-schema";

const wait = (id: string): SchedulerStep => ({ id, type: StepType.WAIT, seconds: 1 });

const branch = (id: string, then: SchedulerStep[]): SchedulerStep => ({
  id,
  type: StepType.CONDITION,
  conditions: { match: "all", items: [] },
  then,
  else: [],
});

const input = (extra: Record<string, unknown> = {}) => ({
  name: "Nightly restart",
  enabled: true,
  timezone: "Europe/Moscow",
  triggers: [
    {
      id: "tr1",
      type: TriggerType.SCHEDULE,
      schedule: { mode: ScheduleMode.CRON, expression: "0 4 * * *" },
    },
    {
      id: "tr2",
      type: TriggerType.PLAYER_EVENT,
      event: PlayerEventKind.CHAT,
      players: ["Steve"],
      pattern: "^!restart(\\s+now)?$",
    },
  ],
  conditions: {
    match: "all",
    items: [
      {
        type: ConditionType.METRIC,
        metric: MetricKind.PLAYERS_ONLINE,
        op: CompareOp.LTE,
        value: 2,
      },
      {
        type: ConditionType.GROUP,
        match: "any",
        checks: [{ type: ConditionType.TIME_WINDOW, from: "22:00", to: "06:00" }],
      },
    ],
  },
  steps: [
    { id: "s1", type: StepType.COUNTDOWN, seconds: 30, message: "&e{time}" },
    branch("s2", [{ id: "s3", type: StepType.POWER, action: PowerAction.RESTART }]),
  ],
  options: { cooldownSec: 600, notifyOnFailure: true },
  ...extra,
});

const reason = (body: unknown) => {
  try {
    parseTaskInput(body);
    return null;
  } catch (e) {
    expect(e).toBeInstanceOf(BadRequestException);
    return (e as Error).message;
  }
};

describe("parseTaskInput", () => {
  test("a valid task parses as is", () => {
    const body = input();
    expect(parseTaskInput(body)).toEqual(body as never);
  });

  test("the first problem comes back with its path", () => {
    expect(reason(input({ name: "  " }))).toContain("name");
    expect(reason(input({ steps: [] }))).toContain("steps");
  });

  test("a bad regex in a trigger is rejected", () => {
    const msg = reason(
      input({ triggers: [{ id: "c", type: TriggerType.CONSOLE, pattern: "Done (" }] }),
    );
    expect(msg).toContain("triggers.0.pattern");
    expect(msg).toContain("invalid regular expression");
  });

  test("conditions nest at most three levels deep", () => {
    const deep = branch("a", [branch("b", [branch("c", [wait("d")])])]);
    expect(reason(input({ steps: [deep] }))).toContain("at most 3 levels");
    const ok = branch("a", [branch("b", [branch("c", [])])]);
    expect(reason(input({ steps: [ok] }))).toBeNull();
  });

  test("step ids are unique across branches", () => {
    expect(
      reason(input({ steps: [wait("x"), branch("b", [wait("x")])] })),
    ).toContain("Duplicate step id x");
  });

  test("steps in branches count toward the limit", () => {
    const many = Array.from({ length: MAX_STEPS }, (_, i) => wait(`w${i}`));
    expect(reason(input({ steps: many }))).toBeNull();
    expect(reason(input({ steps: [...many, wait("extra")] }))).toContain(
      `at most ${MAX_STEPS} steps`,
    );
    const nested = [...many.slice(1), branch("b", [wait("in")])];
    expect(reason(input({ steps: nested }))).toContain(`at most ${MAX_STEPS} steps`);
  });

  test("messenger and webhook fields are checked", () => {
    expect(
      reason(
        input({
          steps: [{ id: "t", type: StepType.TELEGRAM, chatId: "not a chat", text: "hi" }],
        }),
      ),
    ).toContain("chat id");
    expect(
      reason(
        input({
          steps: [{ id: "w", type: StepType.WEBHOOK, url: "ftp://x", method: "POST" }],
        }),
      ),
    ).toContain("http(s)");
  });
});

describe("walkSteps", () => {
  test("yields every step with its depth, then before else", () => {
    const tree: SchedulerStep[] = [
      wait("a"),
      {
        id: "c",
        type: StepType.CONDITION,
        conditions: { match: "all", items: [] },
        then: [wait("t")],
        else: [branch("e", [wait("ee")])],
      },
    ];
    expect([...walkSteps(tree)].map(({ step, depth }) => `${step.id}:${depth}`)).toEqual([
      "a:0",
      "c:0",
      "t:1",
      "e:1",
      "ee:2",
    ]);
  });
});
