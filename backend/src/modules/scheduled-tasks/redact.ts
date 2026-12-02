import { StepType, type IScheduledTask, type SchedulerStep } from "@shared/types/scheduler.types";

const HIDDEN = "••••••";

function redactStep(step: SchedulerStep): SchedulerStep {
  switch (step.type) {
    case StepType.TELEGRAM:
      return { ...step, botToken: step.botToken ? HIDDEN : step.botToken };
    case StepType.DISCORD:
      return { ...step, webhookUrl: hostOnly(step.webhookUrl) };
    case StepType.WEBHOOK:
      return {
        ...step,
        url: hostOnly(step.url),
        headers: step.headers
          ? Object.fromEntries(Object.keys(step.headers).map((k) => [k, HIDDEN]))
          : undefined,
      };
    case StepType.CONDITION:
      return { ...step, then: step.then.map(redactStep), else: step.else.map(redactStep) };
    default:
      return step;
  }
}

function hostOnly(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.protocol}//${parsed.host}/${HIDDEN}`;
  } catch {
    return HIDDEN;
  }
}

/** Tokens and hook URLs stay with those who can edit the task */
export function redactTask<T extends IScheduledTask>(task: T): T {
  return { ...task, steps: task.steps.map(redactStep) };
}
