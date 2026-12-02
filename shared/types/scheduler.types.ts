// A task is "when" (triggers), "only if" (conditions) and "do" (steps)

///
/// Schedule, the form of a schedule trigger
///

export enum ScheduleMode {
  SIMPLE = "simple",
  CRON = "cron",
  ONCE = "once",
}

export enum SimpleScheduleKind {
  INTERVAL = "interval",
  DAILY = "daily",
  WEEKLY = "weekly",
}

export enum IntervalUnit {
  MINUTES = "minutes",
  HOURS = "hours",
}

export interface SimpleSchedulePayload {
  kind: SimpleScheduleKind;
  // INTERVAL
  intervalValue?: number;
  intervalUnit?: IntervalUnit;
  // DAILY/WEEKLY
  time?: string; // HH:mm
  weekdays?: number[]; // 0..6, Sunday=0
}

export interface OnceSchedulePayload {
  // ISO string of the local-time chosen in the form
  isoDateTime: string;
}

export interface CronSchedulePayload {
  expression: string;
}

export type SchedulePayload =
  | ({ mode: ScheduleMode.SIMPLE } & SimpleSchedulePayload)
  | ({ mode: ScheduleMode.CRON } & CronSchedulePayload)
  | ({ mode: ScheduleMode.ONCE } & OnceSchedulePayload);

///
/// Triggers
///

export enum TriggerType {
  SCHEDULE = "schedule",
  SERVER_EVENT = "server_event",
  PLAYER_EVENT = "player_event",
  CONSOLE = "console",
  THRESHOLD = "threshold",
}

export enum ServerEventKind {
  STARTED = "started",
  STOPPED = "stopped",
  CRASHED = "crashed",
  ERROR = "error",
  LOW_TPS = "low_tps",
  BACKUP_FAILED = "backup_failed",
}

/** Player events come from Kubek Companion */
export enum PlayerEventKind {
  JOIN = "join",
  FIRST_JOIN = "first_join",
  QUIT = "quit",
  DEATH = "death",
  CHAT = "chat",
  KICK = "kick",
}

export enum MetricKind {
  PLAYERS_ONLINE = "players_online",
  TPS = "tps",
  MSPT = "mspt",
  HEAP_PERCENT = "heap_percent",
  CPU_PERCENT = "cpu_percent",
  RAM_MB = "ram_mb",
}

export enum CompareOp {
  GT = "gt",
  GTE = "gte",
  LT = "lt",
  LTE = "lte",
  EQ = "eq",
  NEQ = "neq",
}

export interface ScheduleTrigger {
  id: string;
  type: TriggerType.SCHEDULE;
  schedule: SchedulePayload;
}

export interface ServerEventTrigger {
  id: string;
  type: TriggerType.SERVER_EVENT;
  event: ServerEventKind;
}

export interface PlayerEventTrigger {
  id: string;
  type: TriggerType.PLAYER_EVENT;
  event: PlayerEventKind;
  /** Only these nicknames, empty means anyone */
  players?: string[];
  /** Case insensitive regex over the chat message or death cause */
  pattern?: string;
}

export interface ConsoleTrigger {
  id: string;
  type: TriggerType.CONSOLE;
  /** Case insensitive regex over a console line, groups become {match1}.. */
  pattern: string;
}

export interface ThresholdTrigger {
  id: string;
  type: TriggerType.THRESHOLD;
  metric: MetricKind;
  op: CompareOp;
  value: number;
  /** How long the value has to hold before it fires, once per stretch */
  forSec: number;
}

export type SchedulerTrigger =
  | ScheduleTrigger
  | ServerEventTrigger
  | PlayerEventTrigger
  | ConsoleTrigger
  | ThresholdTrigger;

///
/// Conditions, a flat list with one level of groups
///

export enum ConditionType {
  SERVER_STATUS = "server_status",
  METRIC = "metric",
  PLAYER_ONLINE = "player_online",
  TIME_WINDOW = "time_window",
  VARIABLE = "variable",
  COMPANION = "companion",
  GROUP = "group",
}

export enum TextOp {
  EQUALS = "equals",
  NOT_EQUALS = "not_equals",
  CONTAINS = "contains",
  MATCHES = "matches",
}

export type ConditionMatch = "all" | "any";

export interface ServerStatusCheck {
  type: ConditionType.SERVER_STATUS;
  /** One of ServerStatus */
  status: string;
  not?: boolean;
}

export interface MetricCheck {
  type: ConditionType.METRIC;
  metric: MetricKind;
  op: CompareOp;
  value: number;
}

export interface PlayerOnlineCheck {
  type: ConditionType.PLAYER_ONLINE;
  /** Nickname, variables like {player} work */
  player: string;
  not?: boolean;
}

export interface TimeWindowCheck {
  type: ConditionType.TIME_WINDOW;
  /** HH:mm, a window past midnight like 22:00-06:00 works */
  from: string;
  to: string;
  /** 0..6, Sunday=0, empty means every day */
  weekdays?: number[];
  not?: boolean;
}

export interface VariableCheck {
  type: ConditionType.VARIABLE;
  /** Variable name without braces, like player or message */
  variable: string;
  op: TextOp;
  value: string;
}

export interface CompanionCheck {
  type: ConditionType.COMPANION;
  not?: boolean;
}

export type ConditionCheck =
  | ServerStatusCheck
  | MetricCheck
  | PlayerOnlineCheck
  | TimeWindowCheck
  | VariableCheck
  | CompanionCheck;

export interface ConditionGroup {
  type: ConditionType.GROUP;
  match: ConditionMatch;
  checks: ConditionCheck[];
}

export type ConditionItem = ConditionCheck | ConditionGroup;

export interface ConditionSet {
  match: ConditionMatch;
  items: ConditionItem[];
}

///
/// Steps
///

export enum StepType {
  POWER = "power",
  COMMAND = "command",
  MESSAGE = "message",
  COUNTDOWN = "countdown",
  PLAYER = "player",
  WAIT = "wait",
  WAIT_STATUS = "wait_status",
  BACKUP = "backup",
  CONDITION = "condition",
  RUN_TASK = "run_task",
  EXIT = "exit",
  NOTIFY = "notify",
  TELEGRAM = "telegram",
  DISCORD = "discord",
  WEBHOOK = "webhook",
}

export enum PowerAction {
  START = "start",
  STOP = "stop",
  RESTART = "restart",
  KILL = "kill",
}

export enum PlayerAction {
  KICK = "kick",
  BAN = "ban",
  PARDON = "pardon",
  WHITELIST_ADD = "whitelist_add",
  WHITELIST_REMOVE = "whitelist_remove",
  OP = "op",
  DEOP = "deop",
}

export type NotifyRecipients = "owner" | "server" | "users";
export type NotifyChannel = "inbox" | "telegram";

interface StepBase {
  id: string;
  /** Keep going when this step fails, by default the run stops */
  continueOnError?: boolean;
}

export interface PowerStep extends StepBase {
  type: StepType.POWER;
  action: PowerAction;
}

export interface CommandStep extends StepBase {
  type: StepType.COMMAND;
  /** One command per line */
  command: string;
}

export interface MessageStep extends StepBase {
  type: StepType.MESSAGE;
  /** & color codes work */
  text: string;
  /** Chat line or a title on screen, the title needs Kubek Companion */
  display: "chat" | "title";
}

export interface CountdownStep extends StepBase {
  type: StepType.COUNTDOWN;
  seconds: number;
  /** {s} and {time} are replaced, & color codes work */
  message: string;
}

export interface PlayerStep extends StepBase {
  type: StepType.PLAYER;
  action: PlayerAction;
  player: string;
  reason?: string;
}

export interface WaitStep extends StepBase {
  type: StepType.WAIT;
  seconds: number;
}

export interface WaitStatusStep extends StepBase {
  type: StepType.WAIT_STATUS;
  /** One of ServerStatus */
  status: string;
  timeoutSec: number;
}

export interface BackupStep extends StepBase {
  type: StepType.BACKUP;
  nameTemplate: string;
  description?: string;
}

export interface ConditionStep extends StepBase {
  type: StepType.CONDITION;
  conditions: ConditionSet;
  then: SchedulerStep[];
  else: SchedulerStep[];
}

export interface RunTaskStep extends StepBase {
  type: StepType.RUN_TASK;
  taskId: string;
}

export interface ExitStep extends StepBase {
  type: StepType.EXIT;
}

export interface NotifyStep extends StepBase {
  type: StepType.NOTIFY;
  text: string;
  recipients: NotifyRecipients;
  /** For recipients "users" */
  userIds?: string[];
  channels: NotifyChannel[];
}

export interface TelegramStep extends StepBase {
  type: StepType.TELEGRAM;
  chatId: string;
  text: string;
  /** Own bot, the panel bot when empty */
  botToken?: string;
}

export interface DiscordStep extends StepBase {
  type: StepType.DISCORD;
  webhookUrl: string;
  text: string;
  username?: string;
}

export interface WebhookStep extends StepBase {
  type: StepType.WEBHOOK;
  url: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  headers?: Record<string, string>;
  body?: string;
}

export type SchedulerStep =
  | PowerStep
  | CommandStep
  | MessageStep
  | CountdownStep
  | PlayerStep
  | WaitStep
  | WaitStatusStep
  | BackupStep
  | ConditionStep
  | RunTaskStep
  | ExitStep
  | NotifyStep
  | TelegramStep
  | DiscordStep
  | WebhookStep;

export type WebhookActionPayload = Pick<
  WebhookStep,
  "url" | "method" | "headers" | "body"
>;

///
/// Task
///

export interface SchedulerTaskOptions {
  /** Skip firings closer than this to the previous run */
  cooldownSec?: number;
  /** Tell the owner when a run fails */
  notifyOnFailure?: boolean;
}

export interface IScheduledTask {
  id: string;
  serverId: string;
  name: string;
  enabled: boolean;
  /** IANA timezone for schedules and time windows, server time when null */
  timezone: string | null;
  triggers: SchedulerTrigger[];
  conditions: ConditionSet;
  steps: SchedulerStep[];
  options: SchedulerTaskOptions;
  ownerId: string;
  createdAt: number;
  updatedAt: number;
  lastRunAt: number | null;
  lastRunStatus: ScheduledRunStatus | null;
  lastRunError: string | null;
  // Computed by the backend for UI
  nextRunAt?: number | null;
}

/** What the create and update endpoints take */
export interface ScheduledTaskInput {
  name: string;
  enabled: boolean;
  timezone?: string | null;
  triggers: SchedulerTrigger[];
  conditions?: ConditionSet;
  steps: SchedulerStep[];
  options?: SchedulerTaskOptions;
}

///
/// Runs
///

export enum ScheduledRunStatus {
  RUNNING = "running",
  SUCCESS = "success",
  FAILED = "failed",
  /** Conditions were not met */
  SKIPPED = "skipped",
}

export enum ScheduledRunTrigger {
  CRON = "cron",
  MANUAL = "manual",
  ONCE = "once",
  EVENT = "event",
  TASK = "task",
}

export type RunStepStatus = "success" | "failed" | "skipped";

export interface IRunStepLog {
  stepId: string;
  type: StepType;
  status: RunStepStatus;
  /** Nesting under a condition step */
  depth: number;
  /** Which branch a condition took */
  branch?: "then" | "else";
  startedAt: number;
  durationMs: number;
  output?: string;
  error?: string;
}

export interface IRunLog {
  /** Short description of what fired it, like "player join: Steve" */
  reason?: string;
  /** Trigger variables the run started with */
  vars?: Record<string, string>;
  /** Failed checks when the run was skipped */
  unmet?: string[];
  steps: IRunStepLog[];
}

export interface IScheduledTaskRun {
  id: string;
  taskId: string;
  serverId: string;
  startedAt: number;
  finishedAt: number | null;
  durationMs: number | null;
  status: ScheduledRunStatus;
  triggeredBy: ScheduledRunTrigger;
  output: string | null;
  error: string | null;
  log: IRunLog | null;
}

/** Variables every template can use */
export const BASE_TEMPLATE_VARS = [
  "server",
  "task",
  "trigger",
  "date",
  "time",
  "datetime",
  "online",
  "maxPlayers",
  "tps",
] as const;

/** Extra variables a trigger brings */
export const TRIGGER_TEMPLATE_VARS: Record<TriggerType, readonly string[]> = {
  [TriggerType.SCHEDULE]: [],
  [TriggerType.SERVER_EVENT]: ["event", "error"],
  [TriggerType.PLAYER_EVENT]: ["player", "uuid", "message", "reason", "killer"],
  [TriggerType.CONSOLE]: ["line", "match1", "match2", "match3"],
  [TriggerType.THRESHOLD]: ["metric", "value"],
};
