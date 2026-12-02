import { BASE_TEMPLATE_VARS, TRIGGER_TEMPLATE_VARS, type SchedulerTrigger } from "@shared/types/scheduler.types";

/** Variables a step can use, the base ones plus what the task's triggers bring */
export function availableVars(triggers: SchedulerTrigger[]): string[] {
  const extra = new Set<string>();
  for (const trigger of triggers) for (const name of TRIGGER_TEMPLATE_VARS[trigger.type]) extra.add(name);
  return [...BASE_TEMPLATE_VARS, "stamp", ...extra];
}
