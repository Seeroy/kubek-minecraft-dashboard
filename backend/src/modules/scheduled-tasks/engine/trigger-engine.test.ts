import type { AppEventsService } from "@/core/events/app-events.service";
import type { AppEventMap, AppEventName } from "@/core/events/app-events.types";
import { fake } from "@/testing/fake";
import { afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import type { CompanionEvent } from "@shared/types/companion.types";
import {
  CompareOp,
  type IScheduledTask,
  MetricKind,
  PlayerEventKind,
  ScheduleMode,
  type SchedulerTrigger,
  ServerEventKind,
  TriggerType,
} from "@shared/types/scheduler.types";
import { ServerStatus } from "@shared/types/server/server.types";
import type { ServerProbeService } from "./server-probe.service";
import { type TriggerFire, TriggerEngine } from "./trigger-engine";

const T0 = Date.parse("2026-12-02T12:00:00Z");

let handlers: Map<string, ((payload: any) => void)[]>;
let metric: number | null;
let fires: TriggerFire[];
let touched: Map<string, number>;
let engine: TriggerEngine;

function emit<K extends AppEventName>(event: K, payload: AppEventMap[K]): void {
  for (const handler of handlers.get(event) ?? []) handler(payload);
}

function task(triggers: SchedulerTrigger[], extra: Partial<IScheduledTask> = {}): IScheduledTask {
  const t: IScheduledTask = {
    id: "t1",
    serverId: "srv",
    name: "Task",
    enabled: true,
    timezone: null,
    triggers,
    conditions: { match: "all", items: [] },
    steps: [],
    options: {},
    ownerId: "u",
    createdAt: 0,
    updatedAt: 0,
    lastRunAt: null,
    lastRunStatus: null,
    lastRunError: null,
    ...extra,
  };
  engine.sync(t);
  return t;
}

const companion = (...events: Partial<CompanionEvent>[]) =>
  emit("companion.events", {
    serverId: "srv",
    events: events.map((e) => ({ type: "join", ts: 0, ...e }) as CompanionEvent),
  });

const consoleLine = (line: string, serverId = "srv") =>
  emit("server.console_line", { serverId, line });

const statusChanged = (status: ServerStatus) =>
  emit("server.status_changed", { serverId: "srv", serverName: "S", status });

// The threshold ticker is private, the interval is too slow for a test
const tick = () => (engine as unknown as { tick(): Promise<void> }).tick();

beforeEach(() => {
  setSystemTime(new Date(T0));
  handlers = new Map();
  metric = null;
  fires = [];
  touched = new Map();
  engine = new TriggerEngine(
    fake<AppEventsService>({
      on: (event, handler) => {
        const list = handlers.get(event) ?? [];
        list.push(handler as (payload: any) => void);
        handlers.set(event, list);
        return () => undefined;
      },
    }),
    fake<ServerProbeService>({ metric: () => Promise.resolve(metric) }),
  );
  engine.start({
    fire: (f) => fires.push(f),
    powerTouchedAt: (id) => touched.get(id),
  });
});

afterEach(() => {
  engine.onModuleDestroy();
  setSystemTime();
});

describe("sync", () => {
  test("only enabled tasks with a non schedule trigger are kept", () => {
    const consoleTrigger: SchedulerTrigger = { id: "c", type: TriggerType.CONSOLE, pattern: "x" };
    task([consoleTrigger], { id: "off", enabled: false });
    task(
      [
        {
          id: "s",
          type: TriggerType.SCHEDULE,
          schedule: { mode: ScheduleMode.CRON, expression: "* * * * *" },
        },
      ],
      { id: "cron" },
    );
    task([consoleTrigger], { id: "on" });
    consoleLine("x");
    expect(fires.map((f) => f.task.id)).toEqual(["on"]);

    engine.forget("on");
    consoleLine("x");
    expect(fires).toHaveLength(1);
  });
});

describe("player events", () => {
  test("a join fires with the player filter, case insensitive", () => {
    task([
      { id: "j", type: TriggerType.PLAYER_EVENT, event: PlayerEventKind.JOIN, players: ["steve"] },
    ]);
    companion({ name: "Alex", uuid: "a" }, { name: "Steve", uuid: "s" }, { type: "quit", name: "Steve" });
    expect(fires).toHaveLength(1);
    expect(fires[0].reason).toBe("join: Steve");
    expect(fires[0].vars).toMatchObject({ player: "Steve", uuid: "s" });
  });

  test("a first join also counts as a join", () => {
    task([{ id: "f", type: TriggerType.PLAYER_EVENT, event: PlayerEventKind.FIRST_JOIN }]);
    companion({ name: "Old" }, { name: "New", firstJoin: true });
    expect(fires.map((f) => f.vars.player)).toEqual(["New"]);
  });

  test("a chat pattern matches and its groups become variables", () => {
    task([
      {
        id: "c",
        type: TriggerType.PLAYER_EVENT,
        event: PlayerEventKind.CHAT,
        pattern: "^!tp (\\w+) (\\w+)$",
      },
    ]);
    companion(
      { type: "chat", name: "Steve", message: "hello" },
      { type: "chat", name: "Steve", message: "!TP Alex home" },
    );
    expect(fires).toHaveLength(1);
    expect(fires[0].reason).toBe("chat: Steve");
    expect(fires[0].vars).toMatchObject({
      player: "Steve",
      message: "!TP Alex home",
      match1: "Alex",
      match2: "home",
    });
  });

  test("events of other servers are ignored", () => {
    task([{ id: "j", type: TriggerType.PLAYER_EVENT, event: PlayerEventKind.JOIN }]);
    emit("companion.events", {
      serverId: "other",
      events: [{ type: "join", ts: 0, name: "Steve" }],
    });
    expect(fires).toEqual([]);
  });
});

describe("console", () => {
  test("a regex over console lines, groups become variables", () => {
    task([{ id: "c", type: TriggerType.CONSOLE, pattern: "done \\((\\d+\\.\\d+)s\\)" }]);
    consoleLine("[Server] Preparing level");
    consoleLine("[Server] Done (12.5s)! For help, type help");
    expect(fires).toHaveLength(1);
    expect(fires[0].vars).toEqual({
      line: "[Server] Done (12.5s)! For help, type help",
      match1: "12.5",
    });
    expect(fires[0].reason).toStartWith("console: [Server] Done");
  });
});

describe("server events", () => {
  test("a status change to running fires started", () => {
    task([{ id: "s", type: TriggerType.SERVER_EVENT, event: ServerEventKind.STARTED }]);
    statusChanged(ServerStatus.STARTING);
    statusChanged(ServerStatus.RUNNING);
    expect(fires).toHaveLength(1);
    expect(fires[0].reason).toBe("server started");
    expect(fires[0].vars).toEqual({ event: ServerEventKind.STARTED });
  });

  test("the task's own power change is not caught again for a while", () => {
    task([{ id: "s", type: TriggerType.SERVER_EVENT, event: ServerEventKind.STOPPED }]);
    touched.set("t1", T0 - 60_000);
    statusChanged(ServerStatus.STOPPED);
    expect(fires).toEqual([]);

    setSystemTime(new Date(T0 + 3 * 60_000));
    statusChanged(ServerStatus.STOPPED);
    expect(fires).toHaveLength(1);
  });

  test("other tasks still see the change", () => {
    task([{ id: "s", type: TriggerType.SERVER_EVENT, event: ServerEventKind.STOPPED }], { id: "a" });
    task([{ id: "s", type: TriggerType.SERVER_EVENT, event: ServerEventKind.STOPPED }], { id: "b" });
    touched.set("a", T0);
    statusChanged(ServerStatus.STOPPED);
    expect(fires.map((f) => f.task.id)).toEqual(["b"]);
  });
});

describe("rate limit", () => {
  test("a task fires at most 30 times in ten minutes", () => {
    task([{ id: "c", type: TriggerType.CONSOLE, pattern: "spam" }]);
    for (let i = 0; i < 40; i++) consoleLine("spam");
    expect(fires).toHaveLength(30);

    setSystemTime(new Date(T0 + 10 * 60_000 + 1));
    consoleLine("spam");
    expect(fires).toHaveLength(31);
  });
});

describe("thresholds", () => {
  const at = (sec: number) => setSystemTime(new Date(T0 + sec * 1000));

  beforeEach(() => {
    task([
      {
        id: "h",
        type: TriggerType.THRESHOLD,
        metric: MetricKind.TPS,
        op: CompareOp.LT,
        value: 15,
        forSec: 60,
      },
    ]);
  });

  test("fires once after the value held long enough", async () => {
    metric = 12;
    await tick();
    at(30);
    await tick();
    expect(fires).toEqual([]);
    at(60);
    await tick();
    expect(fires).toHaveLength(1);
    expect(fires[0].reason).toBe("tps < 15 (12)");
    expect(fires[0].vars).toEqual({ metric: MetricKind.TPS, value: "12" });
    at(120);
    await tick();
    expect(fires).toHaveLength(1);
  });

  test("re-arms after the value lets go", async () => {
    metric = 10;
    await tick();
    at(60);
    await tick();
    expect(fires).toHaveLength(1);

    metric = 20;
    at(70);
    await tick();
    metric = 10;
    at(80);
    await tick();
    at(130);
    await tick();
    expect(fires).toHaveLength(1);
    at(140);
    await tick();
    expect(fires).toHaveLength(2);
  });

  test("an unknown value breaks the stretch", async () => {
    metric = 10;
    await tick();
    metric = null;
    at(30);
    await tick();
    metric = 10;
    at(60);
    await tick();
    expect(fires).toEqual([]);
    at(119);
    await tick();
    expect(fires).toEqual([]);
    at(120);
    await tick();
    expect(fires).toHaveLength(1);
  });
});
