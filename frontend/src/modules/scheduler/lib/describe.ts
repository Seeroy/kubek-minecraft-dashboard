import type { Translator } from "@/locales/types";
import {
  ConditionType,
  StepType,
  TriggerType,
  type ConditionCheck,
  type ConditionItem,
  type ConditionSet,
  type IScheduledTask,
  type SchedulerStep,
  type SchedulerTrigger,
} from "@shared/types/scheduler.types";
import { OP_SIGN } from "./catalog";
import { describeSchedule } from "./schedule";

const clip = (text: string, max = 80) => (text.length > max ? `${text.slice(0, max - 3)}...` : text);
const hostOf = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};
const firstLine = (text: string) => text.split("\n").find((l) => l.trim()) ?? "";

export function describeTrigger(trigger: SchedulerTrigger, t: Translator): string {
  switch (trigger.type) {
    case TriggerType.SCHEDULE:
      return describeSchedule(trigger.schedule, t);
    case TriggerType.SERVER_EVENT:
      return t(`serverEvents.${trigger.event}`);
    case TriggerType.PLAYER_EVENT: {
      const base = t(`playerEvents.${trigger.event}`);
      const who = trigger.players?.length ? `: ${trigger.players.join(", ")}` : "";
      const pattern = trigger.pattern ? ` /${trigger.pattern}/` : "";
      return clip(`${base}${who}${pattern}`);
    }
    case TriggerType.CONSOLE:
      return clip(t("describeTrigger.console", trigger.pattern));
    case TriggerType.THRESHOLD:
      return t("describeTrigger.threshold", t(`metrics.${trigger.metric}`), OP_SIGN[trigger.op], trigger.value, formatSeconds(trigger.forSec, t));
  }
}

export function describeCheck(check: ConditionCheck, t: Translator): string {
  switch (check.type) {
    case ConditionType.METRIC:
      return `${t(`metrics.${check.metric}`)} ${OP_SIGN[check.op]} ${check.value}`;
    case ConditionType.SERVER_STATUS:
      return t(check.not ? "describeCheck.statusNot" : "describeCheck.status", t(`statuses.${check.status}`));
    case ConditionType.PLAYER_ONLINE:
      return t(check.not ? "describeCheck.playerOffline" : "describeCheck.playerOnline", check.player || "?");
    case ConditionType.TIME_WINDOW:
      return t(check.not ? "describeCheck.timeOutside" : "describeCheck.timeWithin", check.from, check.to);
    case ConditionType.VARIABLE:
      return `{${check.variable}} ${t(`textOps.${check.op}`)} "${check.value}"`;
    case ConditionType.COMPANION:
      return t(check.not ? "describeCheck.companionOff" : "describeCheck.companionOn");
  }
}

function describeItem(item: ConditionItem, t: Translator): string {
  if (item.type !== ConditionType.GROUP) return describeCheck(item, t);
  const joiner = ` ${t(item.match === "all" ? "editor.conditions.and" : "editor.conditions.or")} `;
  return `(${item.checks.map((c) => describeCheck(c, t)).join(joiner)})`;
}

export function describeConditions(set: ConditionSet, t: Translator): string {
  if (!set.items.length) return t("editor.conditions.none");
  const joiner = ` ${t(set.match === "all" ? "editor.conditions.and" : "editor.conditions.or")} `;
  return set.items.map((item) => describeItem(item, t)).join(joiner);
}

/** One line under the step title */
export function describeStep(step: SchedulerStep, t: Translator, taskName?: (id: string) => string | undefined): string {
  switch (step.type) {
    case StepType.POWER:
      return t(`power.${step.action}`);
    case StepType.COMMAND:
      return clip(firstLine(step.command)) || t("editor.empty");
    case StepType.MESSAGE:
      return clip(step.text) || t("editor.empty");
    case StepType.COUNTDOWN:
      return t("describeStep.countdown", formatSeconds(step.seconds, t));
    case StepType.PLAYER:
      return `${t(`playerActions.${step.action}`)}: ${step.player}`;
    case StepType.WAIT:
      return formatSeconds(step.seconds, t);
    case StepType.WAIT_STATUS:
      return t("describeStep.waitStatus", t(`statuses.${step.status}`), formatSeconds(step.timeoutSec, t));
    case StepType.BACKUP:
      return step.nameTemplate;
    case StepType.CONDITION:
      return clip(describeConditions(step.conditions, t), 120);
    case StepType.RUN_TASK:
      return taskName?.(step.taskId) ?? t("describeStep.noTask");
    case StepType.EXIT:
      return t("describeStep.exit");
    case StepType.NOTIFY:
      return clip(step.text) || t("editor.empty");
    case StepType.TELEGRAM:
    case StepType.DISCORD:
      return clip(step.text) || t("editor.empty");
    case StepType.WEBHOOK:
      // The path often carries a token, the host is enough to recognize it
      return `${step.method} ${hostOf(step.url)}`;
  }
}

/** Triggers of a task in one line for the list */
export function describeTriggers(task: IScheduledTask, t: Translator): string {
  if (!task.triggers.length) return t("tasks.manualOnly");
  return task.triggers.map((trigger) => describeTrigger(trigger, t)).join(" · ");
}

export function formatSeconds(total: number, t: Translator): string {
  if (total < 60) return t("units.sec", total);
  if (total < 3600) {
    const m = Math.floor(total / 60);
    const s = total % 60;
    return s ? t("units.minSec", m, s) : t("units.min", m);
  }
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  return m ? t("units.hourMin", h, m) : t("units.hour", h);
}
