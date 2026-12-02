import { StepType, type SchedulerStep } from "@shared/types/scheduler.types";
import { uid } from "./catalog";

export type Branch = "then" | "else";

/** Where a list of steps lives, the root or a branch of a condition step */
export interface ListRef {
  parentId: string | null;
  branch?: Branch;
}

/** Applies fn to the list the ref points at, everything else is copied as is */
export function updateList(steps: SchedulerStep[], ref: ListRef, fn: (list: SchedulerStep[]) => SchedulerStep[]): SchedulerStep[] {
  if (ref.parentId === null) return fn(steps);
  return steps.map((step) => {
    if (step.type !== StepType.CONDITION) return step;
    if (step.id === ref.parentId) {
      const branch = ref.branch ?? "then";
      return { ...step, [branch]: fn(step[branch]) };
    }
    return { ...step, then: updateList(step.then, ref, fn), else: updateList(step.else, ref, fn) };
  });
}

export function replaceStep(steps: SchedulerStep[], next: SchedulerStep): SchedulerStep[] {
  return steps.map((step) => {
    if (step.id === next.id) return next;
    if (step.type === StepType.CONDITION) {
      return { ...step, then: replaceStep(step.then, next), else: replaceStep(step.else, next) };
    }
    return step;
  });
}

export function removeStep(steps: SchedulerStep[], id: string): SchedulerStep[] {
  return steps
    .filter((step) => step.id !== id)
    .map((step) => (step.type === StepType.CONDITION ? { ...step, then: removeStep(step.then, id), else: removeStep(step.else, id) } : step));
}

/** Deep copy with fresh ids, branches included */
export function cloneStep(step: SchedulerStep): SchedulerStep {
  if (step.type === StepType.CONDITION) {
    return { ...step, id: uid(), then: step.then.map(cloneStep), else: step.else.map(cloneStep) };
  }
  return { ...step, id: uid() };
}

/** Puts a copy right after the original in the same list */
export function duplicateStep(steps: SchedulerStep[], id: string): SchedulerStep[] {
  const out: SchedulerStep[] = [];
  for (const step of steps) {
    const inner = step.type === StepType.CONDITION ? { ...step, then: duplicateStep(step.then, id), else: duplicateStep(step.else, id) } : step;
    out.push(inner);
    if (step.id === id) out.push(cloneStep(step));
  }
  return out;
}

export function countSteps(steps: SchedulerStep[]): number {
  return steps.reduce((sum, step) => sum + 1 + (step.type === StepType.CONDITION ? countSteps(step.then) + countSteps(step.else) : 0), 0);
}

export function findStep(steps: SchedulerStep[], id: string): SchedulerStep | null {
  for (const step of steps) {
    if (step.id === id) return step;
    if (step.type === StepType.CONDITION) {
      const found = findStep(step.then, id) ?? findStep(step.else, id);
      if (found) return found;
    }
  }
  return null;
}

/** Every step of the tree in run order */
export function flatSteps(steps: SchedulerStep[]): SchedulerStep[] {
  return steps.flatMap((step) => (step.type === StepType.CONDITION ? [step, ...flatSteps(step.then), ...flatSteps(step.else)] : [step]));
}
