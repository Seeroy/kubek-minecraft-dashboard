import { AppEventsService } from "@/core/events/app-events.service";
import type { AppEventMap } from "@/core/events/app-events.types";
import { Injectable, Logger, OnModuleDestroy } from "@nestjs/common";
import type { CompanionEvent } from "@shared/types/companion.types";
import {
  type ConsoleTrigger,
  type IScheduledTask,
  PlayerEventKind,
  type PlayerEventTrigger,
  ServerEventKind,
  type SchedulerTrigger,
  type ThresholdTrigger,
  TriggerType,
} from "@shared/types/scheduler.types";
import { ServerStatus } from "@shared/types/server/server.types";
import { compare, describeCompare } from "./conditions";
import { ServerProbeService } from "./server-probe.service";
import type { TemplateVars } from "./templating";

const THRESHOLD_TICK_MS = 10_000;
// A task that restarts the server must not catch its own start and stop
const OWN_POWER_ECHO_MS = 3 * 60_000;
// Runaway guard for event driven tasks
const RATE_WINDOW_MS = 10 * 60_000;
const RATE_MAX = 30;

const STATUS_EVENTS: Partial<Record<string, ServerEventKind>> = {
  [ServerStatus.RUNNING]: ServerEventKind.STARTED,
  [ServerStatus.STOPPED]: ServerEventKind.STOPPED,
  [ServerStatus.CRASHED]: ServerEventKind.CRASHED,
};

const PLAYER_EVENTS: Partial<Record<CompanionEvent["type"], PlayerEventKind>> = {
  join: PlayerEventKind.JOIN,
  quit: PlayerEventKind.QUIT,
  death: PlayerEventKind.DEATH,
  chat: PlayerEventKind.CHAT,
  kick: PlayerEventKind.KICK,
};

export interface TriggerFire {
  task: IScheduledTask;
  trigger: SchedulerTrigger;
  reason: string;
  vars: TemplateVars;
}

export interface TriggerEngineHooks {
  fire: (fire: TriggerFire) => void;
  /** Last time the task's own run touched server power */
  powerTouchedAt: (taskId: string) => number | undefined;
}

/** Event, console and threshold triggers, the service keeps the task list in sync */
@Injectable()
export class TriggerEngine implements OnModuleDestroy {
  private readonly logger = new Logger(TriggerEngine.name);
  private readonly tasks = new Map<string, IScheduledTask>();
  /** When a threshold started to hold and whether it fired for this stretch */
  private readonly holding = new Map<string, { since: number; fired: boolean }>();
  private readonly recentFires = new Map<string, number[]>();
  private readonly regexCache = new Map<string, RegExp>();
  private readonly unsubscribe: (() => void)[] = [];
  private hooks: TriggerEngineHooks | null = null;
  private ticker: ReturnType<typeof setInterval> | null = null;
  private ticking = false;

  constructor(
    private readonly events: AppEventsService,
    private readonly probe: ServerProbeService,
  ) {}

  start(hooks: TriggerEngineHooks): void {
    this.hooks = hooks;
    this.unsubscribe.push(
      this.events.on("server.status_changed", (e) => this.onStatus(e)),
      this.events.on("server.error", (e) =>
        this.serverEvent(e.serverId, ServerEventKind.ERROR, { error: e.errorType }),
      ),
      this.events.on("server.low_tps", (e) =>
        this.serverEvent(e.serverId, ServerEventKind.LOW_TPS, { tps: e.tps.toFixed(1) }),
      ),
      this.events.on("backup.operation", (e) => {
        if (e.status === "failed" && e.serverId) {
          this.serverEvent(e.serverId, ServerEventKind.BACKUP_FAILED, {
            error: e.message ?? "",
          });
        }
      }),
      this.events.on("companion.events", (e) => this.onCompanion(e)),
      this.events.on("server.console_line", (e) => this.onConsole(e)),
    );
    this.ticker = setInterval(() => void this.tick(), THRESHOLD_TICK_MS);
  }

  onModuleDestroy(): void {
    for (const off of this.unsubscribe) off();
    if (this.ticker) clearInterval(this.ticker);
  }

  /** Keeps the task if it is on and listens for something besides a schedule */
  sync(task: IScheduledTask): void {
    this.forget(task.id);
    if (task.enabled && task.triggers.some((t) => t.type !== TriggerType.SCHEDULE)) {
      this.tasks.set(task.id, task);
    }
  }

  forget(taskId: string): void {
    this.tasks.delete(taskId);
    for (const key of this.holding.keys()) {
      if (key.startsWith(`${taskId}:`)) this.holding.delete(key);
    }
  }

  private *triggersOf<T extends SchedulerTrigger>(
    serverId: string,
    type: T["type"],
  ): Generator<{ task: IScheduledTask; trigger: T }> {
    for (const task of this.tasks.values()) {
      if (task.serverId !== serverId) continue;
      for (const trigger of task.triggers) {
        if (trigger.type === type) yield { task, trigger: trigger as T };
      }
    }
  }

  private onStatus(e: AppEventMap["server.status_changed"]): void {
    const kind = STATUS_EVENTS[e.status];
    if (kind) this.serverEvent(e.serverId, kind, {});
  }

  private serverEvent(serverId: string, kind: ServerEventKind, vars: TemplateVars): void {
    for (const { task, trigger } of this.triggersOf(serverId, TriggerType.SERVER_EVENT)) {
      if (trigger.type !== TriggerType.SERVER_EVENT || trigger.event !== kind) continue;
      const touched = this.hooks?.powerTouchedAt(task.id);
      if (touched && Date.now() - touched < OWN_POWER_ECHO_MS) continue;
      this.fire(task, trigger, `server ${kind}`, { event: kind, ...vars });
    }
  }

  private onCompanion({ serverId, events }: AppEventMap["companion.events"]): void {
    for (const event of events) {
      const kind = PLAYER_EVENTS[event.type];
      if (!kind) continue;
      const kinds = event.type === "join" && event.firstJoin ? [kind, PlayerEventKind.FIRST_JOIN] : [kind];
      const player = event.name ?? "";
      const text = event.message ?? event.cause ?? event.reason ?? "";
      for (const { task, trigger } of this.triggersOf<PlayerEventTrigger>(serverId, TriggerType.PLAYER_EVENT)) {
        if (!kinds.includes(trigger.event)) continue;
        if (trigger.players?.length && !trigger.players.some((p) => p.toLowerCase() === player.toLowerCase())) {
          continue;
        }
        const match = trigger.pattern ? this.regex(trigger.pattern).exec(text) : null;
        if (trigger.pattern && !match) continue;
        this.fire(task, trigger, `${trigger.event}: ${player}`, {
          player,
          uuid: event.uuid ?? "",
          message: event.message ?? "",
          reason: event.reason ?? event.cause ?? "",
          killer: event.killer ?? "",
          ...groups(match),
        });
      }
    }
  }

  private onConsole({ serverId, line }: AppEventMap["server.console_line"]): void {
    for (const { task, trigger } of this.triggersOf<ConsoleTrigger>(serverId, TriggerType.CONSOLE)) {
      const match = this.regex(trigger.pattern).exec(line);
      if (!match) continue;
      this.fire(task, trigger, `console: ${line.slice(0, 120)}`, { line, ...groups(match) });
    }
  }

  /** Fires once when a value holds for long enough, again only after it lets go */
  private async tick(): Promise<void> {
    if (this.ticking) return;
    this.ticking = true;
    try {
      const now = Date.now();
      for (const task of [...this.tasks.values()]) {
        for (const trigger of task.triggers) {
          if (trigger.type !== TriggerType.THRESHOLD) continue;
          await this.checkThreshold(task, trigger, now);
        }
      }
    } catch (e) {
      this.logger.warn(`Threshold check failed: ${(e as Error).message}`);
    } finally {
      this.ticking = false;
    }
  }

  private async checkThreshold(task: IScheduledTask, trigger: ThresholdTrigger, now: number): Promise<void> {
    const key = `${task.id}:${trigger.id}`;
    const value = await this.probe.metric(task.serverId, trigger.metric);
    if (value === null || !compare(value, trigger.op, trigger.value)) {
      this.holding.delete(key);
      return;
    }
    const state = this.holding.get(key) ?? { since: now, fired: false };
    this.holding.set(key, state);
    if (state.fired || now - state.since < trigger.forSec * 1000) return;
    state.fired = true;
    const shown = Math.round(value * 10) / 10;
    this.fire(task, trigger, `${trigger.metric} ${describeCompare(trigger.op)} ${trigger.value} (${shown})`, {
      metric: trigger.metric,
      value: String(shown),
    });
  }

  private fire(task: IScheduledTask, trigger: SchedulerTrigger, reason: string, vars: TemplateVars): void {
    const now = Date.now();
    const recent = (this.recentFires.get(task.id) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
    if (recent.length >= RATE_MAX) {
      if (recent.length === RATE_MAX) {
        this.logger.warn(`Task ${task.id} fires too often, events are dropped for a while`);
      }
      recent.push(now);
      this.recentFires.set(task.id, recent);
      return;
    }
    recent.push(now);
    this.recentFires.set(task.id, recent);
    this.hooks?.fire({ task, trigger, reason, vars });
  }

  private regex(pattern: string): RegExp {
    let re = this.regexCache.get(pattern);
    if (!re) {
      re = new RegExp(pattern, "i");
      if (this.regexCache.size > 500) this.regexCache.clear();
      this.regexCache.set(pattern, re);
    }
    return re;
  }
}

function groups(match: RegExpExecArray | null): TemplateVars {
  const vars: TemplateVars = {};
  if (!match) return vars;
  for (let i = 1; i < Math.min(match.length, 10); i++) vars[`match${i}`] = match[i] ?? "";
  return vars;
}
