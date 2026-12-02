import type { Tone } from "@/shared/ui/tone";
import {
  CompareOp,
  ConditionType,
  IntervalUnit,
  MetricKind,
  PlayerAction,
  PlayerEventKind,
  PowerAction,
  ScheduleMode,
  ServerEventKind,
  SimpleScheduleKind,
  StepType,
  TextOp,
  TriggerType,
  type ConditionCheck,
  type SchedulerStep,
  type SchedulerTrigger,
} from "@shared/types/scheduler.types";
import { ServerStatus } from "@shared/types/server/server.types";
import {
  Activity,
  Archive,
  Bell,
  CalendarClock,
  CircleStop,
  Clock,
  Gauge,
  GitBranch,
  Hourglass,
  MessageSquare,
  MessagesSquare,
  Power,
  Send,
  Server,
  SquareTerminal,
  Terminal,
  UserCog,
  Users,
  Webhook,
  Workflow,
  type LucideIcon,
} from "lucide-react";

export const uid = () => Math.random().toString(36).slice(2, 10);

export type StepGroup = "server" | "players" | "flow" | "notify";

export interface StepLook {
  icon: LucideIcon;
  tone: Tone;
  group: StepGroup;
}

export const STEP_LOOK: Record<StepType, StepLook> = {
  [StepType.POWER]: { icon: Power, tone: "green", group: "server" },
  [StepType.COMMAND]: { icon: Terminal, tone: "purple", group: "server" },
  [StepType.BACKUP]: { icon: Archive, tone: "blue", group: "server" },
  [StepType.WAIT_STATUS]: { icon: Activity, tone: "cyan", group: "server" },
  [StepType.MESSAGE]: { icon: MessageSquare, tone: "amber", group: "players" },
  [StepType.COUNTDOWN]: { icon: Hourglass, tone: "amber", group: "players" },
  [StepType.PLAYER]: { icon: UserCog, tone: "pink", group: "players" },
  [StepType.CONDITION]: { icon: GitBranch, tone: "purple", group: "flow" },
  [StepType.WAIT]: { icon: Clock, tone: "cyan", group: "flow" },
  [StepType.RUN_TASK]: { icon: Workflow, tone: "blue", group: "flow" },
  [StepType.EXIT]: { icon: CircleStop, tone: "red", group: "flow" },
  [StepType.NOTIFY]: { icon: Bell, tone: "primary", group: "notify" },
  [StepType.TELEGRAM]: { icon: Send, tone: "cyan", group: "notify" },
  [StepType.DISCORD]: { icon: MessagesSquare, tone: "purple", group: "notify" },
  [StepType.WEBHOOK]: { icon: Webhook, tone: "orange", group: "notify" },
};

export const STEP_GROUPS: StepGroup[] = ["server", "players", "flow", "notify"];

export const TRIGGER_LOOK: Record<TriggerType, { icon: LucideIcon; tone: Tone }> = {
  [TriggerType.SCHEDULE]: { icon: CalendarClock, tone: "cyan" },
  [TriggerType.SERVER_EVENT]: { icon: Server, tone: "green" },
  [TriggerType.PLAYER_EVENT]: { icon: Users, tone: "pink" },
  [TriggerType.CONSOLE]: { icon: SquareTerminal, tone: "purple" },
  [TriggerType.THRESHOLD]: { icon: Gauge, tone: "amber" },
};

/** Player triggers and title messages need the plugin */
export const COMPANION_TRIGGERS = new Set<TriggerType>([TriggerType.PLAYER_EVENT]);

export const SERVER_STATUSES = [ServerStatus.RUNNING, ServerStatus.STOPPED, ServerStatus.STARTING, ServerStatus.STOPPING, ServerStatus.CRASHED];
export const COMPARE_OPS = [CompareOp.GT, CompareOp.GTE, CompareOp.LT, CompareOp.LTE, CompareOp.EQ, CompareOp.NEQ];
export const TEXT_OPS = [TextOp.EQUALS, TextOp.NOT_EQUALS, TextOp.CONTAINS, TextOp.MATCHES];
export const METRICS = Object.values(MetricKind);
export const SERVER_EVENTS = Object.values(ServerEventKind);
export const PLAYER_EVENTS = Object.values(PlayerEventKind);
export const POWER_ACTIONS = Object.values(PowerAction);
export const PLAYER_ACTIONS = Object.values(PlayerAction);
export const HTTP_METHODS = ["POST", "GET", "PUT", "PATCH", "DELETE"] as const;

export const OP_SIGN: Record<CompareOp, string> = {
  [CompareOp.GT]: ">",
  [CompareOp.GTE]: "≥",
  [CompareOp.LT]: "<",
  [CompareOp.LTE]: "≤",
  [CompareOp.EQ]: "=",
  [CompareOp.NEQ]: "≠",
};

export function newStep(type: StepType): SchedulerStep {
  const id = uid();
  switch (type) {
    case StepType.POWER:
      return { id, type, action: PowerAction.RESTART };
    case StepType.COMMAND:
      return { id, type, command: "" };
    case StepType.MESSAGE:
      return { id, type, text: "", display: "chat" };
    case StepType.COUNTDOWN:
      return { id, type, seconds: 60, message: "&eRestart in {time}" };
    case StepType.PLAYER:
      return { id, type, action: PlayerAction.KICK, player: "{player}" };
    case StepType.WAIT:
      return { id, type, seconds: 30 };
    case StepType.WAIT_STATUS:
      return { id, type, status: ServerStatus.RUNNING, timeoutSec: 300 };
    case StepType.BACKUP:
      return { id, type, nameTemplate: "auto-{stamp}" };
    case StepType.CONDITION:
      return {
        id,
        type,
        conditions: { match: "all", items: [{ type: ConditionType.METRIC, metric: MetricKind.PLAYERS_ONLINE, op: CompareOp.EQ, value: 0 }] },
        then: [],
        else: [],
      };
    case StepType.RUN_TASK:
      return { id, type, taskId: "" };
    case StepType.EXIT:
      return { id, type };
    case StepType.NOTIFY:
      return { id, type, text: "", recipients: "owner", channels: ["inbox", "telegram"] };
    case StepType.TELEGRAM:
      return { id, type, chatId: "", text: "" };
    case StepType.DISCORD:
      return { id, type, webhookUrl: "", text: "" };
    case StepType.WEBHOOK:
      return { id, type, url: "", method: "POST" };
  }
}

export function newTrigger(type: TriggerType): SchedulerTrigger {
  const id = uid();
  switch (type) {
    case TriggerType.SCHEDULE:
      return { id, type, schedule: { mode: ScheduleMode.SIMPLE, kind: SimpleScheduleKind.DAILY, time: "04:00", intervalValue: 30, intervalUnit: IntervalUnit.MINUTES, weekdays: [1, 3, 5] } };
    case TriggerType.SERVER_EVENT:
      return { id, type, event: ServerEventKind.CRASHED };
    case TriggerType.PLAYER_EVENT:
      return { id, type, event: PlayerEventKind.JOIN };
    case TriggerType.CONSOLE:
      return { id, type, pattern: "" };
    case TriggerType.THRESHOLD:
      return { id, type, metric: MetricKind.PLAYERS_ONLINE, op: CompareOp.EQ, value: 0, forSec: 900 };
  }
}

export const CHECK_TYPES = [
  ConditionType.METRIC,
  ConditionType.SERVER_STATUS,
  ConditionType.PLAYER_ONLINE,
  ConditionType.TIME_WINDOW,
  ConditionType.VARIABLE,
  ConditionType.COMPANION,
] as const;

export type CheckType = (typeof CHECK_TYPES)[number];

export function newCheck(type: CheckType): ConditionCheck {
  switch (type) {
    case ConditionType.METRIC:
      return { type, metric: MetricKind.PLAYERS_ONLINE, op: CompareOp.GT, value: 0 };
    case ConditionType.SERVER_STATUS:
      return { type, status: ServerStatus.RUNNING };
    case ConditionType.PLAYER_ONLINE:
      return { type, player: "" };
    case ConditionType.TIME_WINDOW:
      return { type, from: "08:00", to: "23:00" };
    case ConditionType.VARIABLE:
      return { type, variable: "player", op: TextOp.EQUALS, value: "" };
    case ConditionType.COMPANION:
      return { type };
  }
}

/** Steps that send text and so get the variables helper */
export const TEXT_STEPS = new Set<StepType>([
  StepType.COMMAND,
  StepType.MESSAGE,
  StepType.COUNTDOWN,
  StepType.NOTIFY,
  StepType.TELEGRAM,
  StepType.DISCORD,
  StepType.WEBHOOK,
  StepType.PLAYER,
  StepType.BACKUP,
]);
