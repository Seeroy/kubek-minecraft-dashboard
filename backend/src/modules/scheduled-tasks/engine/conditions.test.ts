import { describe, expect, test } from "bun:test";
import {
  CompareOp,
  type ConditionItem,
  type ConditionSet,
  ConditionType,
  MetricKind,
  TextOp,
} from "@shared/types/scheduler.types";
import { ServerStatus } from "@shared/types/server/server.types";
import {
  type CheckContext,
  compare,
  evaluateConditions,
  inTimeWindow,
  type ServerProbe,
} from "./conditions";

// Wednesday
const WED_2330_UTC = Date.parse("2026-12-02T23:30:00Z");
const THU_0200_UTC = Date.parse("2026-12-03T02:00:00Z");
const WED_1430_UTC = Date.parse("2026-12-02T14:30:00Z");

interface ProbeState {
  status: string | null;
  metrics: Partial<Record<MetricKind, number>>;
  players: string[] | null;
  companion: boolean;
}

function probe(state: Partial<ProbeState> = {}): ServerProbe {
  const s: ProbeState = {
    status: ServerStatus.RUNNING,
    metrics: {},
    players: [],
    companion: true,
    ...state,
  };
  return {
    status: () => s.status,
    metric: (kind) => Promise.resolve(s.metrics[kind] ?? null),
    playerOnline: (name) =>
      s.players === null
        ? null
        : s.players.some((p) => p.toLowerCase() === name.toLowerCase()),
    companionConnected: () => s.companion,
  };
}

function ctx(overrides: Partial<CheckContext> = {}): CheckContext {
  return {
    probe: probe(),
    vars: {},
    now: WED_1430_UTC,
    timezone: "UTC",
    ...overrides,
  };
}

const running: ConditionItem = {
  type: ConditionType.SERVER_STATUS,
  status: ServerStatus.RUNNING,
};
const stopped: ConditionItem = {
  type: ConditionType.SERVER_STATUS,
  status: ServerStatus.STOPPED,
};

const set = (match: "all" | "any", ...items: ConditionItem[]): ConditionSet => ({
  match,
  items,
});

describe("combining checks", () => {
  test("an empty or missing set passes", async () => {
    expect(await evaluateConditions(set("all"), ctx())).toEqual({ ok: true, unmet: [] });
    expect(await evaluateConditions(set("any"), ctx())).toEqual({ ok: true, unmet: [] });
    expect(await evaluateConditions(null, ctx())).toEqual({ ok: true, unmet: [] });
  });

  test("all fails on the first unmet check and names it", async () => {
    expect(await evaluateConditions(set("all", running), ctx())).toEqual({
      ok: true,
      unmet: [],
    });
    expect(await evaluateConditions(set("all", running, stopped), ctx())).toEqual({
      ok: false,
      unmet: ["status is stopped"],
    });
  });

  test("any passes with one match and lists every miss otherwise", async () => {
    expect((await evaluateConditions(set("any", stopped, running), ctx())).ok).toBe(true);
    const crashed: ConditionItem = {
      type: ConditionType.SERVER_STATUS,
      status: ServerStatus.CRASHED,
    };
    expect(await evaluateConditions(set("any", stopped, crashed), ctx())).toEqual({
      ok: false,
      unmet: ["status is stopped", "status is crashed"],
    });
  });

  test("a group combines its own checks", async () => {
    const anyGroup: ConditionItem = {
      type: ConditionType.GROUP,
      match: "any",
      checks: [
        { type: ConditionType.SERVER_STATUS, status: ServerStatus.STOPPED },
        { type: ConditionType.COMPANION },
      ],
    };
    expect((await evaluateConditions(set("all", running, anyGroup), ctx())).ok).toBe(true);

    const offline = ctx({ probe: probe({ companion: false }) });
    const result = await evaluateConditions(set("all", running, anyGroup), offline);
    expect(result).toEqual({
      ok: false,
      unmet: ["status is stopped", "companion online"],
    });

    const allGroup: ConditionItem = { ...anyGroup, match: "all" };
    expect((await evaluateConditions(set("any", allGroup, running), offline)).ok).toBe(true);
  });

  test("not flips a check", async () => {
    const notStopped: ConditionItem = {
      type: ConditionType.SERVER_STATUS,
      status: ServerStatus.STOPPED,
      not: true,
    };
    expect((await evaluateConditions(set("all", notStopped), ctx())).ok).toBe(true);
    const notRunning: ConditionItem = { ...running, not: true };
    expect(await evaluateConditions(set("all", notRunning), ctx())).toEqual({
      ok: false,
      unmet: ["status is not running"],
    });
    const noCompanion: ConditionItem = { type: ConditionType.COMPANION, not: true };
    expect((await evaluateConditions(set("all", noCompanion), ctx())).ok).toBe(false);
  });
});

describe("metric checks", () => {
  const empty: ConditionItem = {
    type: ConditionType.METRIC,
    metric: MetricKind.PLAYERS_ONLINE,
    op: CompareOp.EQ,
    value: 0,
  };

  test("compares the live value", async () => {
    const quiet = ctx({ probe: probe({ metrics: { [MetricKind.PLAYERS_ONLINE]: 0 } }) });
    expect((await evaluateConditions(set("all", empty), quiet)).ok).toBe(true);
    const busy = ctx({ probe: probe({ metrics: { [MetricKind.PLAYERS_ONLINE]: 3 } }) });
    expect(await evaluateConditions(set("all", empty), busy)).toEqual({
      ok: false,
      unmet: ["players_online = 0 (3)"],
    });
  });

  test("an unknown value fails even with not-like operators", async () => {
    const neq: ConditionItem = { ...empty, op: CompareOp.NEQ, value: 5 };
    expect(await evaluateConditions(set("all", neq), ctx())).toEqual({
      ok: false,
      unmet: ["players_online != 5 (unknown)"],
    });
  });

  test("compare covers every operator", () => {
    expect(compare(2, CompareOp.GT, 1)).toBe(true);
    expect(compare(1, CompareOp.GTE, 1)).toBe(true);
    expect(compare(1, CompareOp.LT, 1)).toBe(false);
    expect(compare(1, CompareOp.LTE, 1)).toBe(true);
    expect(compare(1, CompareOp.EQ, 1)).toBe(true);
    expect(compare(1, CompareOp.NEQ, 1)).toBe(false);
  });
});

describe("player online checks", () => {
  test("renders the name from variables, case insensitive", async () => {
    const check: ConditionItem = { type: ConditionType.PLAYER_ONLINE, player: "{player}" };
    const c = ctx({ probe: probe({ players: ["Steve"] }), vars: { player: "steve" } });
    expect((await evaluateConditions(set("all", check), c)).ok).toBe(true);
    const away: ConditionItem = { ...check, not: true };
    expect(await evaluateConditions(set("all", away), c)).toEqual({
      ok: false,
      unmet: ["steve offline"],
    });
  });

  test("fails when nobody can tell, even negated", async () => {
    const c = ctx({ probe: probe({ players: null }) });
    const away: ConditionItem = { type: ConditionType.PLAYER_ONLINE, player: "Alex", not: true };
    expect(await evaluateConditions(set("all", away), c)).toEqual({
      ok: false,
      unmet: ["Alex offline (unknown)"],
    });
  });
});

describe("time windows", () => {
  test("a plain daytime window", () => {
    expect(inTimeWindow("09:00", "18:00", undefined, WED_1430_UTC, "UTC")).toBe(true);
    expect(inTimeWindow("09:00", "14:30", undefined, WED_1430_UTC, "UTC")).toBe(false);
    expect(inTimeWindow("14:30", "15:00", undefined, WED_1430_UTC, "UTC")).toBe(true);
  });

  test("an overnight window covers both sides of midnight", () => {
    expect(inTimeWindow("22:00", "06:00", undefined, WED_2330_UTC, "UTC")).toBe(true);
    expect(inTimeWindow("22:00", "06:00", undefined, THU_0200_UTC, "UTC")).toBe(true);
    expect(inTimeWindow("22:00", "06:00", undefined, WED_1430_UTC, "UTC")).toBe(false);
  });

  test("after midnight the overnight window still counts as the day it started", () => {
    const wed = [3];
    const thu = [4];
    expect(inTimeWindow("22:00", "06:00", wed, WED_2330_UTC, "UTC")).toBe(true);
    expect(inTimeWindow("22:00", "06:00", wed, THU_0200_UTC, "UTC")).toBe(true);
    expect(inTimeWindow("22:00", "06:00", thu, THU_0200_UTC, "UTC")).toBe(false);
    expect(inTimeWindow("22:00", "06:00", thu, WED_2330_UTC, "UTC")).toBe(false);
  });

  test("the task timezone decides the clock and the weekday", () => {
    // 14:30 UTC is 23:30 in Tokyo
    expect(inTimeWindow("23:00", "23:59", undefined, WED_1430_UTC, "Asia/Tokyo")).toBe(true);
    expect(inTimeWindow("23:00", "23:59", undefined, WED_1430_UTC, "UTC")).toBe(false);
    // Wednesday 23:30 UTC is already Thursday 08:30 in Tokyo
    expect(inTimeWindow("08:00", "09:00", [4], WED_2330_UTC, "Asia/Tokyo")).toBe(true);
    expect(inTimeWindow("08:00", "09:00", [3], WED_2330_UTC, "Asia/Tokyo")).toBe(false);
  });

  test("a window check reads the context and can be negated", async () => {
    const night: ConditionItem = {
      type: ConditionType.TIME_WINDOW,
      from: "22:00",
      to: "06:00",
    };
    expect((await evaluateConditions(set("all", night), ctx({ now: THU_0200_UTC }))).ok).toBe(
      true,
    );
    const day: ConditionItem = { ...night, not: true };
    expect(await evaluateConditions(set("all", day), ctx({ now: THU_0200_UTC }))).toEqual({
      ok: false,
      unmet: ["outside 22:00-06:00"],
    });
  });
});

describe("variable checks", () => {
  const check = (op: TextOp, value: string, variable = "message"): ConditionItem => ({
    type: ConditionType.VARIABLE,
    variable,
    op,
    value,
  });
  const vars = { message: "Hello World", player: "Steve" };
  const ok = async (item: ConditionItem) =>
    (await evaluateConditions(set("all", item), ctx({ vars }))).ok;

  test("equals and not equals ignore case", async () => {
    expect(await ok(check(TextOp.EQUALS, "hello world"))).toBe(true);
    expect(await ok(check(TextOp.EQUALS, "hello"))).toBe(false);
    expect(await ok(check(TextOp.NOT_EQUALS, "HELLO WORLD"))).toBe(false);
    expect(await ok(check(TextOp.NOT_EQUALS, "bye"))).toBe(true);
  });

  test("contains and matches", async () => {
    expect(await ok(check(TextOp.CONTAINS, "WORLD"))).toBe(true);
    expect(await ok(check(TextOp.CONTAINS, "moon"))).toBe(false);
    expect(await ok(check(TextOp.MATCHES, "^hello\\s+w"))).toBe(true);
    expect(await ok(check(TextOp.MATCHES, "^world"))).toBe(false);
  });

  test("a broken regex fails instead of throwing", async () => {
    expect(await ok(check(TextOp.MATCHES, "(unclosed"))).toBe(false);
  });

  test("the expected value is rendered, a missing variable is empty", async () => {
    expect(await ok(check(TextOp.CONTAINS, "{player}", "message"))).toBe(false);
    expect(await ok(check(TextOp.EQUALS, "{player}", "player"))).toBe(true);
    expect(await ok(check(TextOp.EQUALS, "", "nothing"))).toBe(true);
    const result = await evaluateConditions(
      set("all", check(TextOp.EQUALS, "{player}", "nothing")),
      ctx({ vars }),
    );
    expect(result.unmet).toEqual(['{nothing} equals "Steve"']);
  });
});
