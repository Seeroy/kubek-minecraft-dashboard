import type { Translator } from "@/locales/types";
import {
  CompareOp,
  ConditionType,
  IntervalUnit,
  MetricKind,
  PlayerEventKind,
  PowerAction,
  ScheduleMode,
  ServerEventKind,
  SimpleScheduleKind,
  StepType,
  TriggerType,
  type ConditionSet,
  type SchedulerStep,
  type SchedulerTaskOptions,
  type SchedulerTrigger,
} from "@shared/types/scheduler.types";
import { ServerStatus } from "@shared/types/server/server.types";
import { Archive, Gauge, HeartPulse, Moon, RotateCw, UserPlus, Users, type LucideIcon } from "lucide-react";
import type { Tone } from "@/shared/ui/tone";
import { uid } from "./catalog";

export interface TaskDraft {
  name: string;
  enabled: boolean;
  timezone: string;
  triggers: SchedulerTrigger[];
  conditions: ConditionSet;
  steps: SchedulerStep[];
  options: SchedulerTaskOptions;
}

export interface TaskTemplate {
  key: string;
  icon: LucideIcon;
  tone: Tone;
  build: (t: Translator) => Omit<TaskDraft, "timezone" | "enabled">;
}

const none: ConditionSet = { match: "all", items: [] };
const running: ConditionSet = { match: "all", items: [{ type: ConditionType.SERVER_STATUS, status: ServerStatus.RUNNING }] };

export const TEMPLATES: TaskTemplate[] = [
  {
    key: "nightlyRestart",
    icon: RotateCw,
    tone: "cyan",
    build: (t) => ({
      name: t("templates.nightlyRestart.title"),
      triggers: [{ id: uid(), type: TriggerType.SCHEDULE, schedule: { mode: ScheduleMode.SIMPLE, kind: SimpleScheduleKind.DAILY, time: "04:00" } }],
      conditions: running,
      steps: [
        { id: uid(), type: StepType.COUNTDOWN, seconds: 300, message: t("templates.nightlyRestart.countdown") },
        { id: uid(), type: StepType.POWER, action: PowerAction.RESTART },
      ],
      options: {},
    }),
  },
  {
    key: "crashRecovery",
    icon: HeartPulse,
    tone: "red",
    build: (t) => ({
      name: t("templates.crashRecovery.title"),
      triggers: [{ id: uid(), type: TriggerType.SERVER_EVENT, event: ServerEventKind.CRASHED }],
      conditions: none,
      steps: [
        { id: uid(), type: StepType.WAIT, seconds: 30 },
        {
          id: uid(),
          type: StepType.CONDITION,
          conditions: { match: "all", items: [{ type: ConditionType.SERVER_STATUS, status: ServerStatus.RUNNING, not: true }] },
          then: [{ id: uid(), type: StepType.POWER, action: PowerAction.START }],
          else: [],
        },
        { id: uid(), type: StepType.NOTIFY, text: t("templates.crashRecovery.notify"), recipients: "server", channels: ["inbox", "telegram"] },
      ],
      options: { cooldownSec: 600, notifyOnFailure: true },
    }),
  },
  {
    key: "idleShutdown",
    icon: Moon,
    tone: "purple",
    build: (t) => ({
      name: t("templates.idleShutdown.title"),
      triggers: [{ id: uid(), type: TriggerType.THRESHOLD, metric: MetricKind.PLAYERS_ONLINE, op: CompareOp.EQ, value: 0, forSec: 900 }],
      conditions: running,
      steps: [
        { id: uid(), type: StepType.POWER, action: PowerAction.STOP },
        { id: uid(), type: StepType.NOTIFY, text: t("templates.idleShutdown.notify"), recipients: "owner", channels: ["inbox"] },
      ],
      options: {},
    }),
  },
  {
    key: "lagRestart",
    icon: Gauge,
    tone: "amber",
    build: (t) => ({
      name: t("templates.lagRestart.title"),
      triggers: [{ id: uid(), type: TriggerType.THRESHOLD, metric: MetricKind.TPS, op: CompareOp.LT, value: 12, forSec: 300 }],
      conditions: running,
      steps: [
        { id: uid(), type: StepType.MESSAGE, text: t("templates.lagRestart.message"), display: "chat" },
        { id: uid(), type: StepType.COUNTDOWN, seconds: 60, message: t("templates.lagRestart.countdown") },
        { id: uid(), type: StepType.POWER, action: PowerAction.RESTART },
      ],
      options: { cooldownSec: 1800 },
    }),
  },
  {
    key: "welcome",
    icon: UserPlus,
    tone: "green",
    build: (t) => ({
      name: t("templates.welcome.title"),
      triggers: [{ id: uid(), type: TriggerType.PLAYER_EVENT, event: PlayerEventKind.FIRST_JOIN }],
      conditions: none,
      steps: [
        { id: uid(), type: StepType.WAIT, seconds: 3 },
        { id: uid(), type: StepType.MESSAGE, text: t("templates.welcome.message"), display: "title" },
        { id: uid(), type: StepType.COMMAND, command: "give {player} minecraft:bread 16" },
      ],
      options: {},
    }),
  },
  {
    key: "joinAlert",
    icon: Users,
    tone: "pink",
    build: (t) => ({
      name: t("templates.joinAlert.title"),
      triggers: [{ id: uid(), type: TriggerType.PLAYER_EVENT, event: PlayerEventKind.JOIN }],
      conditions: none,
      steps: [{ id: uid(), type: StepType.NOTIFY, text: t("templates.joinAlert.notify"), recipients: "owner", channels: ["telegram"] }],
      options: {},
    }),
  },
  {
    key: "backup",
    icon: Archive,
    tone: "blue",
    build: (t) => ({
      name: t("templates.backup.title"),
      triggers: [{ id: uid(), type: TriggerType.SCHEDULE, schedule: { mode: ScheduleMode.SIMPLE, kind: SimpleScheduleKind.INTERVAL, intervalValue: 6, intervalUnit: IntervalUnit.HOURS } }],
      conditions: { match: "all", items: [{ type: ConditionType.METRIC, metric: MetricKind.PLAYERS_ONLINE, op: CompareOp.GT, value: 0 }] },
      steps: [
        { id: uid(), type: StepType.MESSAGE, text: t("templates.backup.message"), display: "chat" },
        { id: uid(), type: StepType.BACKUP, nameTemplate: "auto-{stamp}" },
      ],
      options: { notifyOnFailure: true },
    }),
  },
];
