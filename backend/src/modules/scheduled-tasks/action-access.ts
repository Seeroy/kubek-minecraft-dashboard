import { ForbiddenException } from "@nestjs/common";
import { AccessArea, type AccessLevel } from "@shared/access/areas";
import { canOnServer } from "@shared/access/can";
import { type SchedulerStep, StepType } from "@shared/types/scheduler.types";
import type { IUser } from "@shared/types/user.types";
import { walkSteps } from "./task-schema";

// A task acts for its owner, so a step needs what the same action needs by hand
const STEP_ACCESS: Record<StepType, [AccessArea, AccessLevel] | null> = {
  [StepType.POWER]: [AccessArea.POWER, "write"],
  [StepType.COMMAND]: [AccessArea.CONSOLE, "write"],
  [StepType.MESSAGE]: [AccessArea.CONSOLE, "write"],
  [StepType.COUNTDOWN]: [AccessArea.CONSOLE, "write"],
  [StepType.PLAYER]: [AccessArea.CONSOLE, "write"],
  [StepType.BACKUP]: [AccessArea.BACKUPS, "write"],
  [StepType.WAIT]: null,
  [StepType.WAIT_STATUS]: null,
  [StepType.CONDITION]: null,
  [StepType.RUN_TASK]: null,
  [StepType.EXIT]: null,
  [StepType.NOTIFY]: null,
  [StepType.TELEGRAM]: null,
  [StepType.DISCORD]: null,
  [StepType.WEBHOOK]: null,
};

export function canRunStep(
  user: IUser | null | undefined,
  type: StepType,
  serverId: string,
): boolean {
  const needed = STEP_ACCESS[type];
  return (
    canOnServer(user, AccessArea.SCHEDULER, "write", serverId) &&
    (!needed || canOnServer(user, needed[0], needed[1], serverId))
  );
}

export function assertCanRunSteps(
  user: IUser,
  steps: SchedulerStep[],
  serverId: string,
): void {
  for (const { step } of walkSteps(steps)) {
    if (!canRunStep(user, step.type, serverId)) {
      throw new ForbiddenException(
        "You can't schedule an action you can't run yourself",
      );
    }
  }
}
