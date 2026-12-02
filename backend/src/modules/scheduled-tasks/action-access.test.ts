import { describe, expect, test } from "bun:test";
import { ForbiddenException } from "@nestjs/common";
import { AccessArea } from "@shared/access/areas";
import {
  PowerAction,
  type SchedulerStep,
  StepType,
} from "@shared/types/scheduler.types";
import { userWith } from "@/testing/user";
import { assertCanRunSteps, canRunStep } from "./action-access";

const scheduler = { [AccessArea.SCHEDULER]: "write" } as const;

describe("scheduled steps", () => {
  test("a command needs console write on top of the scheduler", () => {
    const viewer = userWith({ ...scheduler, [AccessArea.CONSOLE]: "read" });
    const operator = userWith({ ...scheduler, [AccessArea.CONSOLE]: "write" });

    expect(canRunStep(viewer, StepType.COMMAND, "s")).toBe(false);
    expect(canRunStep(operator, StepType.COMMAND, "s")).toBe(true);
  });

  test("power steps need power write, backups need backups write", () => {
    const u = userWith({ ...scheduler, [AccessArea.POWER]: "write" });
    expect(canRunStep(u, StepType.POWER, "s")).toBe(true);
    expect(canRunStep(u, StepType.BACKUP, "s")).toBe(false);
  });

  test("a webhook only needs the scheduler, but on a reachable server", () => {
    const u = userWith(scheduler, {
      serversRestrict: { enabled: true, allowed: ["mine"] },
    });
    expect(canRunStep(u, StepType.WEBHOOK, "mine")).toBe(true);
    expect(canRunStep(u, StepType.WEBHOOK, "other")).toBe(false);
    expect(canRunStep(userWith({}), StepType.WEBHOOK, "mine")).toBe(false);
  });

  test("steps inside condition branches are checked too", () => {
    const u = userWith(scheduler);
    const steps: SchedulerStep[] = [
      {
        id: "c",
        type: StepType.CONDITION,
        conditions: { match: "all", items: [] },
        then: [{ id: "w", type: StepType.WAIT, seconds: 1 }],
        else: [{ id: "p", type: StepType.POWER, action: PowerAction.STOP }],
      },
    ];
    expect(() => assertCanRunSteps(u, steps, "s")).toThrow(ForbiddenException);
    expect(() =>
      assertCanRunSteps(
        userWith({ ...scheduler, [AccessArea.POWER]: "write" }),
        steps,
        "s",
      ),
    ).not.toThrow();
  });
});
