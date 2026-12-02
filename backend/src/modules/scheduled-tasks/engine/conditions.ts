import {
  CompareOp,
  type ConditionCheck,
  type ConditionItem,
  type ConditionSet,
  ConditionType,
  type MetricKind,
  TextOp,
} from "@shared/types/scheduler.types";
import type { TemplateVars } from "./templating";
import { render } from "./templating";

/** Live state of one server the checks read */
export interface ServerProbe {
  status(): string | null;
  /** null when the value is unknown, the check then fails */
  metric(kind: MetricKind): Promise<number | null>;
  /** null when nobody can tell, Kubek Companion is offline */
  playerOnline(name: string): boolean | null;
  companionConnected(): boolean;
}

export interface CheckContext {
  probe: ServerProbe;
  vars: TemplateVars;
  now: number;
  timezone: string | null;
}

export interface ConditionResult {
  ok: boolean;
  /** Checks that failed, for the run log */
  unmet: string[];
}

export const EMPTY_CONDITIONS: ConditionSet = { match: "all", items: [] };

export function compare(left: number, op: CompareOp, right: number): boolean {
  switch (op) {
    case CompareOp.GT:
      return left > right;
    case CompareOp.GTE:
      return left >= right;
    case CompareOp.LT:
      return left < right;
    case CompareOp.LTE:
      return left <= right;
    case CompareOp.EQ:
      return left === right;
    case CompareOp.NEQ:
      return left !== right;
  }
}

const OP_SIGN: Record<CompareOp, string> = {
  [CompareOp.GT]: ">",
  [CompareOp.GTE]: ">=",
  [CompareOp.LT]: "<",
  [CompareOp.LTE]: "<=",
  [CompareOp.EQ]: "=",
  [CompareOp.NEQ]: "!=",
};

export function describeCompare(op: CompareOp): string {
  return OP_SIGN[op];
}

function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/** Minutes since midnight and weekday in the timezone */
export function localClock(
  now: number,
  timezone: string | null,
): { minutes: number; weekday: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    ...(timezone ? { timeZone: timezone } : {}),
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hourCycle: "h23",
  }).formatToParts(new Date(now));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return {
    minutes: Number(get("hour")) * 60 + Number(get("minute")),
    weekday: Math.max(0, days.indexOf(get("weekday"))),
  };
}

export function inTimeWindow(
  from: string,
  to: string,
  weekdays: number[] | undefined,
  now: number,
  timezone: string | null,
): boolean {
  const { minutes, weekday } = localClock(now, timezone);
  const start = minutesOf(from);
  const end = minutesOf(to);
  // Past midnight the window belongs to the day it started
  const overnight = end <= start;
  const inside = overnight
    ? minutes >= start || minutes < end
    : minutes >= start && minutes < end;
  if (!inside) return false;
  if (!weekdays?.length) return true;
  const day = overnight && minutes < end ? (weekday + 6) % 7 : weekday;
  return weekdays.includes(day);
}

function textMatches(value: string, op: TextOp, expected: string): boolean {
  switch (op) {
    case TextOp.EQUALS:
      return value.toLowerCase() === expected.toLowerCase();
    case TextOp.NOT_EQUALS:
      return value.toLowerCase() !== expected.toLowerCase();
    case TextOp.CONTAINS:
      return value.toLowerCase().includes(expected.toLowerCase());
    case TextOp.MATCHES:
      try {
        return new RegExp(expected, "i").test(value);
      } catch {
        return false;
      }
  }
}

async function evaluateCheck(
  check: ConditionCheck,
  ctx: CheckContext,
): Promise<{ ok: boolean; label: string }> {
  const flip = (ok: boolean, not?: boolean) => (not ? !ok : ok);
  switch (check.type) {
    case ConditionType.SERVER_STATUS: {
      const ok = ctx.probe.status() === check.status;
      return {
        ok: flip(ok, check.not),
        label: `status ${check.not ? "is not" : "is"} ${check.status}`,
      };
    }
    case ConditionType.METRIC: {
      const value = await ctx.probe.metric(check.metric);
      const label = `${check.metric} ${describeCompare(check.op)} ${check.value}`;
      if (value === null) return { ok: false, label: `${label} (unknown)` };
      return { ok: compare(value, check.op, check.value), label: `${label} (${round(value)})` };
    }
    case ConditionType.PLAYER_ONLINE: {
      const name = render(check.player, ctx.vars);
      const online = ctx.probe.playerOnline(name);
      const label = `${name} ${check.not ? "offline" : "online"}`;
      if (online === null) return { ok: false, label: `${label} (unknown)` };
      return { ok: flip(online, check.not), label };
    }
    case ConditionType.TIME_WINDOW: {
      const ok = inTimeWindow(check.from, check.to, check.weekdays, ctx.now, ctx.timezone);
      return {
        ok: flip(ok, check.not),
        label: `${check.not ? "outside" : "within"} ${check.from}-${check.to}`,
      };
    }
    case ConditionType.VARIABLE: {
      const value = ctx.vars[check.variable] ?? "";
      const expected = render(check.value, ctx.vars);
      return {
        ok: textMatches(value, check.op, expected),
        label: `{${check.variable}} ${check.op} "${expected}"`,
      };
    }
    case ConditionType.COMPANION: {
      const ok = ctx.probe.companionConnected();
      return {
        ok: flip(ok, check.not),
        label: `companion ${check.not ? "offline" : "online"}`,
      };
    }
  }
}

async function evaluateItem(
  item: ConditionItem,
  ctx: CheckContext,
): Promise<{ ok: boolean; unmet: string[] }> {
  if (item.type !== ConditionType.GROUP) {
    const { ok, label } = await evaluateCheck(item, ctx);
    return { ok, unmet: ok ? [] : [label] };
  }
  return combine(item.match, item.checks, ctx);
}

async function combine(
  match: "all" | "any",
  items: ConditionItem[],
  ctx: CheckContext,
): Promise<ConditionResult> {
  if (items.length === 0) return { ok: true, unmet: [] };
  const unmet: string[] = [];
  for (const item of items) {
    const result = await evaluateItem(item, ctx);
    if (match === "any" && result.ok) return { ok: true, unmet: [] };
    if (match === "all" && !result.ok) return { ok: false, unmet: result.unmet };
    unmet.push(...result.unmet);
  }
  return match === "all" ? { ok: true, unmet: [] } : { ok: false, unmet };
}

/** Empty set passes */
export function evaluateConditions(
  set: ConditionSet | null | undefined,
  ctx: CheckContext,
): Promise<ConditionResult> {
  if (!set) return Promise.resolve({ ok: true, unmet: [] });
  return combine(set.match, set.items, ctx);
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
