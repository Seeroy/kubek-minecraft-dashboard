import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { AppEventsService } from "@/core/events/app-events.service";
import type {
  ServerSleepRepository,
  SleepRecord,
} from "@/modules/database/repositories/server-sleep.repository";
import type { ServersRepository } from "@/modules/database/repositories/servers.repository";
import { LaunchHooks } from "@/modules/instances/launch-hooks";
import type { ServerTypesRegistry } from "@/modules/server-types/server-types-registry.service";
import type { ServersService } from "@/modules/servers/servers.service";
import { fake } from "@/testing/fake";
import type { ServerEventsService } from "@/ws/services/server-events.service";
import { type IServer, ServerStatus } from "@shared/types/server/server.types";
import fs from "fs";
import net from "net";
import os from "os";
import path from "path";
import {
  fetchStatus,
  handshake,
  mcString,
  NextState,
  PacketReader,
  packet,
  readString,
} from "./mc-protocol";
import { DEFAULT_NOTE, SLEEP_DEFAULTS, SleepService } from "./sleep.service";
import { WakeListener } from "./wake-listener";

const MINUTE = 60_000;

let cwd: string;
let root: string;
let port: number;
let online: number;
let running: boolean;
let lists: number;
let starts: number;
let record: SleepRecord;
let hooks: LaunchHooks;
let service: SleepService;
/** Stands in for the real server process */
let process_: WakeListener | null;

const freePort = () =>
  new Promise<number>((resolve) => {
    const probe = net.createServer().listen(0, () => {
      const address = probe.address() as net.AddressInfo;
      probe.close(() => resolve(address.port));
    });
  });

async function runFakeServer(): Promise<void> {
  process_ = new WakeListener({
    status: () => ({
      version: { name: "Paper 1.21.4", protocol: 769 },
      players: { max: 7, online },
      description: "My world",
      favicon: "data:image/png;base64,AAAA",
    }),
    onLogin: () => Promise.resolve("real server"),
  });
  await process_.listen(port);
  running = true;
}

async function stopFakeServer(): Promise<void> {
  running = false;
  await process_?.close();
  process_ = null;
}

/** Join like a client does and return the disconnect text */
function join(name: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new PacketReader();
    const socket = net.connect({ host: "127.0.0.1", port });
    socket.on("error", reject);
    socket.on("connect", () => {
      socket.write(handshake("localhost", port, NextState.LOGIN));
      socket.write(packet(0, mcString(name), Buffer.alloc(16)));
    });
    socket.on("data", (chunk: Buffer) => {
      const [answer] = reader.push(chunk);
      if (!answer) return;
      socket.destroy();
      resolve(
        (JSON.parse(readString(answer.body).value) as { text: string }).text,
      );
    });
  });
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

beforeEach(async () => {
  cwd = process.cwd();
  root = fs.mkdtempSync(path.join(os.tmpdir(), "kubek-sleep-"));
  process.chdir(root);
  fs.mkdirSync(path.join(root, "servers", "s1"), { recursive: true });
  port = await freePort();
  online = 0;
  starts = 0;
  lists = 0;
  record = {
    ...SLEEP_DEFAULTS,
    serverId: "s1",
    enabled: true,
    sleeping: false,
    lastStatus: null,
    lastStartMs: 42_000,
  };
  hooks = new LaunchHooks();
  await runFakeServer();

  const server = () =>
    fake<IServer>({
      id: "s1",
      blueprintId: "com.kubek.paper",
      status: running ? ServerStatus.RUNNING : ServerStatus.STOPPED,
    });
  const instance = {
    isRunning: () => running,
    stop: async () => {
      await stopFakeServer();
      return true;
    },
    writeLog: () => {},
    resolvePorts: () =>
      Promise.resolve([{ port, protocol: "tcp", primary: true }]),
    readServerProperties: () => Promise.resolve({}),
  };
  service = new SleepService(
    fake<ServerSleepRepository>({
      find: () => record,
      findEnabled: () => (record.enabled ? [record] : []),
      save: (next) => {
        record = next;
      },
      patch: (_id, changes) => {
        record = { ...record, ...changes };
      },
    }),
    fake<ServersRepository>({ findById: server, findAll: () => [] }),
    fake<ServersService>({
      getInstance: () => instance as never,
      start: async () => {
        await hooks.run("s1");
        starts++;
        await runFakeServer();
      },
    }),
    fake<ServerTypesRegistry>({ get: () => undefined }),
    fake<AppEventsService>({ on: () => () => {} }),
    hooks,
    fake<ServerEventsService>({ emitServerList: () => void lists++ }),
  );
  service.onModuleInit();
  await settle();
});

afterEach(async () => {
  await service.onModuleDestroy();
  await stopFakeServer();
  process.chdir(cwd);
  fs.rmSync(root, { recursive: true, force: true });
});

async function fallAsleep(): Promise<void> {
  const now = Date.now();
  await service.tick(now);
  await service.tick(now + record.idleMinutes * MINUTE);
}

describe("SleepService", () => {
  test("stays up while someone is online", async () => {
    online = 1;
    await fallAsleep();

    expect(running).toBe(true);
    expect(record.sleeping).toBe(false);
  });

  test("waits the whole idle time", async () => {
    const now = Date.now();
    await service.tick(now);
    await service.tick(now + record.idleMinutes * MINUTE - 1000);

    expect(running).toBe(true);
  });

  test("stops an empty server and answers the server list for it", async () => {
    await fallAsleep();

    const status = await fetchStatus("127.0.0.1", port);

    expect(running).toBe(false);
    expect(status?.players).toEqual({ max: 7, online: 0 });
    expect(status?.version?.protocol).toBe(769);
    expect(status?.favicon).toBe("data:image/png;base64,AAAA");
    expect(JSON.stringify(status?.description)).toContain("My world");
    expect(JSON.stringify(status?.description)).toContain(DEFAULT_NOTE);
    await settle();
    expect(starts).toBe(0);
  });

  test("wakes on a join and tells how long to wait", async () => {
    await fallAsleep();

    const text = await join("Steve");
    await settle();

    expect(text).toContain("42 s");
    expect(starts).toBe(1);
    expect(record.sleeping).toBe(false);
    expect((await fetchStatus("127.0.0.1", port))?.players?.max).toBe(7);
  });

  test("only whitelisted names wake it when asked to", async () => {
    record.whitelistOnly = true;
    fs.writeFileSync(
      path.join(root, "servers", "s1", "whitelist.json"),
      JSON.stringify([{ name: "Alex" }]),
    );
    await fallAsleep();

    expect(await join("Steve")).toBe(DEFAULT_NOTE);
    await settle();
    expect(starts).toBe(0);

    await join("alex");
    await settle();
    expect(starts).toBe(1);
  });

  test("a manual start frees the port first", async () => {
    await fallAsleep();

    await hooks.run("s1");
    await runFakeServer();

    expect(running).toBe(true);
    expect(service.view("s1").sleeping).toBe(false);
  });

  test("a stop calls off the wake up and keeps sleep mode on", async () => {
    await fallAsleep();
    const published = lists;

    expect(await hooks.release("s1")).toBe(true);
    await service.tick();

    expect(await fetchStatus("127.0.0.1", port)).toBeNull();
    expect(record.sleeping).toBe(false);
    expect(record.enabled).toBe(true);
    expect(lists).toBe(published + 1);
    expect(await hooks.release("s1")).toBe(false);
  });

  test("turning sleep mode off frees the port", async () => {
    await fallAsleep();

    await service.update("s1", { ...SLEEP_DEFAULTS, enabled: false });

    expect(await fetchStatus("127.0.0.1", port)).toBeNull();
  });
});
