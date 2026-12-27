import { AppEventsService } from "@/core/events/app-events.service";
import { getErrorMessage } from "@/core/utils/error";
import { getServerPath } from "@/core/utils/serverPath";
import { ServerEventsService } from "@/ws/services/server-events.service";
import {
  ServerSleepRepository,
  type SleepRecord,
} from "@/modules/database/repositories/server-sleep.repository";
import { ServersRepository } from "@/modules/database/repositories/servers.repository";
import { LaunchHooks } from "@/modules/instances/launch-hooks";
import { ServerTypesRegistry } from "@/modules/server-types/server-types-registry.service";
import { ServersService } from "@/modules/servers/servers.service";
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { type IServer, ServerStatus } from "@shared/types/server/server.types";
import type {
  ServerSleepSettings,
  ServerSleepView,
  SleepUnsupportedReason,
} from "@shared/types/sleep.types";
import { existsSync, promises as fs } from "fs";
import { join } from "path";
import { fetchStatus, type StatusResponse } from "./mc-protocol";
import { WakeListener } from "./wake-listener";

const TICK_MS = 15_000;
// Used until the first start has been timed
const DEFAULT_START_SECONDS = 60;

export const SLEEP_DEFAULTS: ServerSleepSettings = {
  enabled: false,
  idleMinutes: 10,
  whitelistOnly: false,
  message: "",
  note: "",
};

// Sent while the panel user has not saved texts of their own
export const DEFAULT_MESSAGE =
  "Server is starting, join again in about {seconds} s";
export const DEFAULT_NOTE = "Sleeping, join to wake it up";

interface Address {
  port: number;
  /** server-ip, empty means every interface */
  ip?: string;
}

/** Stops empty servers and wakes them when a player tries to join */
@Injectable()
export class SleepService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SleepService.name);
  private readonly listeners = new Map<
    string,
    { listener: WakeListener; port: number }
  >();
  private readonly idleSince = new Map<string, number>();
  private readonly startedAt = new Map<string, number>();
  private readonly waking = new Set<string>();
  // Opening and closing of one server's listener never overlap
  private readonly queues = new Map<string, Promise<unknown>>();
  private timer: ReturnType<typeof setInterval> | undefined;
  private ticking = false;

  constructor(
    private readonly records: ServerSleepRepository,
    private readonly serversRepo: ServersRepository,
    private readonly servers: ServersService,
    private readonly registry: ServerTypesRegistry,
    private readonly events: AppEventsService,
    private readonly launchHooks: LaunchHooks,
    private readonly serverEvents: ServerEventsService,
  ) {}

  onModuleInit(): void {
    this.launchHooks.register((serverId) => this.beforeLaunch(serverId));
    this.launchHooks.onRelease((serverId) => this.release(serverId));
    this.events.on("server.status_changed", ({ serverId, status }) =>
      this.timeStart(serverId, status),
    );
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    this.timer.unref();
    // Sleeping servers of the last run get their listeners back
    void this.tick();
  }

  async onModuleDestroy(): Promise<void> {
    clearInterval(this.timer);
    await Promise.all(
      [...this.listeners.keys()].map((id) => this.closeListener(id)),
    );
  }

  view(serverId: string): ServerSleepView {
    const server = this.requireServer(serverId);
    const record = this.records.find(serverId);
    const reason = this.unsupportedReason(server);
    return {
      enabled: record?.enabled ?? SLEEP_DEFAULTS.enabled,
      idleMinutes: record?.idleMinutes ?? SLEEP_DEFAULTS.idleMinutes,
      whitelistOnly: record?.whitelistOnly ?? SLEEP_DEFAULTS.whitelistOnly,
      message: record?.message ?? SLEEP_DEFAULTS.message,
      note: record?.note ?? SLEEP_DEFAULTS.note,
      sleeping: this.listeners.has(serverId),
      lastStartSeconds: record?.lastStartMs
        ? Math.round(record.lastStartMs / 1000)
        : null,
      unsupported: reason,
    };
  }

  async update(
    serverId: string,
    settings: ServerSleepSettings,
  ): Promise<ServerSleepView> {
    const server = this.requireServer(serverId);
    if (settings.enabled && this.unsupportedReason(server)) {
      throw new BadRequestException("Sleep mode is not supported here");
    }
    const current = this.records.find(serverId);
    this.records.save({
      serverId,
      sleeping: settings.enabled && !!current?.sleeping,
      lastStatus: current?.lastStatus ?? null,
      lastStartMs: current?.lastStartMs ?? null,
      ...settings,
    });
    this.idleSince.delete(serverId);
    if (!settings.enabled) await this.closeListener(serverId);
    if (current?.sleeping && !settings.enabled) this.publishList();
    return this.view(serverId);
  }

  /** One pass over servers with sleep on, never two at once */
  async tick(now = Date.now()): Promise<void> {
    if (this.ticking) return;
    this.ticking = true;
    try {
      const records = this.records.findEnabled();
      const active = new Set(records.map((record) => record.serverId));
      // Deleted servers leave their listeners behind
      for (const id of this.listeners.keys()) {
        if (!active.has(id)) await this.closeListener(id);
      }
      for (const record of records) {
        await this.check(record, now).catch((error: unknown) => {
          this.logger.warn(
            `Sleep check of ${record.serverId}: ${getErrorMessage(error)}`,
          );
        });
      }
    } finally {
      this.ticking = false;
    }
  }

  private async check(record: SleepRecord, now: number): Promise<void> {
    const { serverId } = record;
    const server = this.serversRepo.findById(serverId);
    if (!server || this.unsupportedReason(server)) return;
    const instance = this.servers.getInstance(serverId);

    if (instance.isRunning()) {
      if (record.sleeping) this.setSleeping(serverId, false);
      if (server.status !== ServerStatus.RUNNING) return;
      const address = await this.address(serverId);
      const status =
        address && (await fetchStatus(address.ip || "127.0.0.1", address.port));
      // No answer is not the same as empty
      if (!status || status.players?.online !== 0) {
        this.idleSince.delete(serverId);
        return;
      }
      const since = this.idleSince.get(serverId) ?? now;
      this.idleSince.set(serverId, since);
      if (now - since >= record.idleMinutes * 60_000) {
        await this.sleep(serverId, status);
      }
      return;
    }

    this.idleSince.delete(serverId);
    if (record.sleeping && !this.waking.has(serverId)) {
      await this.openListener(serverId);
    }
  }

  private async sleep(serverId: string, status: StatusResponse): Promise<void> {
    const instance = this.servers.getInstance(serverId);
    this.idleSince.delete(serverId);
    this.logger.log(`Server ${serverId} is empty, putting it to sleep`);
    instance.writeLog("[kubek] Nobody is online, the server goes to sleep");
    this.records.patch(serverId, { lastStatus: JSON.stringify(status) });
    await instance.stop();
    if (instance.isRunning()) return;
    this.setSleeping(serverId, true);
    await this.openListener(serverId);
  }

  private openListener(serverId: string): Promise<void> {
    return this.inTurn(serverId, async () => {
      const record = this.records.find(serverId);
      if (!record?.enabled || !record.sleeping) return;
      if (this.servers.getInstance(serverId).isRunning()) return;
      const address = await this.address(serverId);
      if (!address) return;
      const open = this.listeners.get(serverId);
      if (open?.port === address.port) return;
      if (open) await open.listener.close();
      this.listeners.delete(serverId);

      const listener = new WakeListener({
        status: () => this.sleepingStatus(serverId),
        onLogin: (name) => this.onLogin(serverId, name),
      });
      try {
        await listener.listen(address.port, address.ip);
      } catch (error) {
        // Another server may hold the port for now, the next tick retries
        this.logger.debug(
          `Port ${address.port} is busy: ${getErrorMessage(error)}`,
        );
        return;
      }
      this.listeners.set(serverId, { listener, port: address.port });
    });
  }

  private closeListener(serverId: string): Promise<void> {
    return this.inTurn(serverId, async () => {
      const open = this.listeners.get(serverId);
      if (!open) return;
      this.listeners.delete(serverId);
      await open.listener.close();
    });
  }

  // Free the port for the process about to start, also from a sleeping neighbour
  private async beforeLaunch(serverId: string): Promise<void> {
    this.setSleeping(serverId, false);
    await this.closeListener(serverId);
    if (this.listeners.size === 0) return;
    const port = (await this.address(serverId))?.port;
    for (const [id, open] of this.listeners) {
      if (open.port === port) await this.closeListener(id);
    }
  }

  /** A stop asked for a sleeping server leaves it just stopped */
  private async release(serverId: string): Promise<boolean> {
    if (!this.records.find(serverId)?.sleeping) return false;
    this.setSleeping(serverId, false);
    await this.closeListener(serverId);
    return true;
  }

  // The server lists show who is asleep
  private setSleeping(serverId: string, sleeping: boolean): void {
    const record = this.records.find(serverId);
    if (!record || record.sleeping === sleeping) return;
    this.records.patch(serverId, { sleeping });
    this.publishList();
  }

  private publishList(): void {
    this.serverEvents.emitServerList(this.serversRepo.findAll());
  }

  private async onLogin(serverId: string, name: string): Promise<string> {
    const record = this.records.find(serverId);
    if (!record) return DEFAULT_NOTE;
    if (record.whitelistOnly && !(await this.isWhitelisted(serverId, name))) {
      return record.note || DEFAULT_NOTE;
    }
    // Answer first, the start closes this very connection's listener
    setImmediate(() => void this.wake(serverId, name));
    const seconds = record.lastStartMs
      ? Math.round(record.lastStartMs / 1000)
      : DEFAULT_START_SECONDS;
    const message = record.message || DEFAULT_MESSAGE;
    return message.replaceAll("{seconds}", String(seconds));
  }

  private async wake(serverId: string, name: string): Promise<void> {
    if (this.waking.has(serverId)) return;
    this.waking.add(serverId);
    try {
      this.logger.log(`Waking ${serverId}, ${name} is joining`);
      await this.servers.start(serverId);
      // A failed start task does not throw
      if (!this.servers.getInstance(serverId).isRunning()) {
        this.setSleeping(serverId, true);
      }
    } catch (error) {
      this.logger.warn(`Wake of ${serverId}: ${getErrorMessage(error)}`);
      // Stay reachable so the next join can try again
      this.setSleeping(serverId, true);
    } finally {
      this.waking.delete(serverId);
    }
  }

  private sleepingStatus(serverId: string): StatusResponse {
    const record = this.records.find(serverId);
    let cached: StatusResponse = {};
    try {
      cached = JSON.parse(record?.lastStatus ?? "{}") as StatusResponse;
    } catch {
      // broken cache, the defaults do
    }
    const motd = cached.description;
    return {
      version: cached.version ?? { name: "Kubek", protocol: -1 },
      players: { max: cached.players?.max ?? 20, online: 0 },
      favicon: cached.favicon,
      description: {
        text: "",
        extra: [
          typeof motd === "string" ? { text: motd } : (motd ?? { text: "" }),
          { text: `\n${record?.note || DEFAULT_NOTE}`, color: "gray" },
        ],
      },
    };
  }

  private async isWhitelisted(serverId: string, name: string) {
    try {
      const list = JSON.parse(
        await fs.readFile(
          join(getServerPath(serverId), "whitelist.json"),
          "utf8",
        ),
      ) as { name?: string }[];
      const wanted = name.toLowerCase();
      return list.some((entry) => entry.name?.toLowerCase() === wanted);
    } catch {
      return false;
    }
  }

  private async address(serverId: string): Promise<Address | null> {
    const instance = this.servers.getInstance(serverId);
    const ports = await instance.resolvePorts();
    const port = ports.find((p) => p.primary && p.protocol === "tcp")?.port;
    if (!port) return null;
    const ip = (await instance.readServerProperties())?.["server-ip"]?.trim();
    return { port, ip: ip || undefined };
  }

  private unsupportedReason(server: IServer): SleepUnsupportedReason | null {
    const manifest = this.registry.get(server.blueprintId)?.manifest;
    const protocol = manifest?.query?.protocol ?? "minecraft-java";
    if (protocol !== "minecraft-java") return "protocol";
    // A panel container can't hold the port a sibling container publishes
    if (server.runtimeKind === "docker" && existsSync("/.dockerenv")) {
      return "docker";
    }
    return null;
  }

  private timeStart(serverId: string, status: ServerStatus): void {
    if (status === ServerStatus.STARTING) {
      this.startedAt.set(serverId, Date.now());
      return;
    }
    const from = this.startedAt.get(serverId);
    this.startedAt.delete(serverId);
    if (status !== ServerStatus.RUNNING || !from) return;
    // Timed before sleep mode is ever set up, so the number is there at once
    const record = this.records.find(serverId) ?? {
      ...SLEEP_DEFAULTS,
      serverId,
      sleeping: false,
      lastStatus: null,
      lastStartMs: null,
    };
    this.records.save({ ...record, lastStartMs: Date.now() - from });
  }

  private requireServer(serverId: string): IServer {
    const server = this.serversRepo.findById(serverId);
    if (!server) throw new NotFoundException("Server not found");
    return server;
  }

  private inTurn(serverId: string, work: () => Promise<void>): Promise<void> {
    const previous = this.queues.get(serverId) ?? Promise.resolve();
    const next = previous.then(work, work);
    this.queues.set(serverId, next);
    return next;
  }
}
