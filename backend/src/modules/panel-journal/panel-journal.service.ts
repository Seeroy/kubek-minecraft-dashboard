import { writeFileAtomic } from "@/core/utils/atomicWrite";
import { getErrorMessage } from "@/core/utils/error";
import { panelLog } from "@/core/utils/panel-log";
import { getVersion } from "@/core/utils/updates";
import { ServersRepository } from "@/modules/database/repositories/servers.repository";
import { InstancesRegistry } from "@/modules/instances/instances.registry";
import {
  type ProcessStats,
  ProcessStatsService,
} from "@/modules/metrics-history/services/process-stats.service";
import {
  BeforeApplicationShutdown,
  Injectable,
  Logger,
  OnApplicationShutdown,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { promises as fs } from "fs";
import os from "os";
import { join } from "path";
import { gigabytes, HostLoadMeter } from "./host-load";

export const LOGS_DIR = "logs";
const STATE_FILE = "kubek.state.json";
const HEARTBEAT_MS = 60_000;
const REPORT_EVERY_BEATS = 60;

/** Last thing the panel knew about itself, read back after a hard death */
interface JournalState {
  seenAt: number;
  load: string;
  /** Signal of a shutdown that has started */
  stopping?: string;
  clean: boolean;
}

/**
 * Writes load and the reason of every stop into the panel log. A killed process
 * can't log anything, so a heartbeat lets the next start tell what happened
 */
@Injectable()
export class PanelJournalService
  implements
    OnModuleInit,
    OnModuleDestroy,
    BeforeApplicationShutdown,
    OnApplicationShutdown
{
  private readonly logger = new Logger(PanelJournalService.name);
  private readonly meter = new HostLoadMeter();
  private readonly statePath = join(process.cwd(), LOGS_DIR, STATE_FILE);
  private timer: ReturnType<typeof setInterval> | undefined;
  private beats = 0;
  private state: JournalState = { seenAt: 0, load: "", clean: false };

  constructor(
    private readonly servers: ServersRepository,
    private readonly instances: InstancesRegistry,
    private readonly stats: ProcessStatsService,
  ) {}

  async onModuleInit(): Promise<void> {
    await fs.mkdir(join(process.cwd(), LOGS_DIR), { recursive: true });
    await this.reportPreviousRun();
    void panelLog.write("info", `Kubek ${getVersion()} started`);
    await this.beat();
    this.timer = setInterval(() => void this.tick(), HEARTBEAT_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  async beforeApplicationShutdown(signal?: string): Promise<void> {
    // Read before the first await, servers are being stopped alongside
    const load = this.summary();
    this.state = { ...this.state, stopping: signal ?? "close" };
    void panelLog.write(
      "info",
      `Stopping on ${this.state.stopping} after ${uptime(process.uptime())}. ${load}`,
    );
    await this.save(load);
  }

  async onApplicationShutdown(): Promise<void> {
    this.state.clean = true;
    await this.save(this.state.load);
    await panelLog.write("info", "Stopped");
  }

  private async tick(): Promise<void> {
    await this.beat();
    if (++this.beats % REPORT_EVERY_BEATS !== 0) return;
    await panelLog.write("info", `Load: ${await this.report()}`);
  }

  private beat(): Promise<void> {
    return this.save(this.summary());
  }

  // Cheap enough for every minute, no process table reads
  private summary(): string {
    const running = this.runningIds().map((id) => this.nameOf(id));
    return `${this.meter.read()}, running: ${running.join(", ") || "none"}`;
  }

  // Hourly, with what each server takes
  private async report(): Promise<string> {
    const host = this.meter.read();
    const stats = await this.stats.collect().catch((): ProcessStats[] => []);
    const byId = new Map(stats.map((s) => [s.serverId, s] as const));
    const running = this.runningIds().map((id) => {
      const used = byId.get(id);
      if (!used) return this.nameOf(id);
      const cpu = used.cpu === null ? "?" : Math.round(used.cpu);
      return `${this.nameOf(id)} (CPU ${cpu}%, ${gigabytes(used.memoryBytes)} GB)`;
    });
    return `${host}, running: ${running.join(", ") || "none"}`;
  }

  private runningIds(): string[] {
    return this.instances
      .findAll()
      .filter((instance) => instance.isRunning())
      .map((instance) => instance.serverId);
  }

  private nameOf(serverId: string): string {
    return this.servers.findById(serverId)?.name ?? serverId;
  }

  private async save(load: string): Promise<void> {
    this.state = { ...this.state, load, seenAt: Date.now() };
    try {
      await writeFileAtomic(this.statePath, JSON.stringify(this.state));
    } catch (error) {
      this.logger.debug(`Heartbeat not saved: ${getErrorMessage(error)}`);
    }
  }

  private async reportPreviousRun(): Promise<void> {
    let previous: JournalState;
    try {
      previous = JSON.parse(
        await fs.readFile(this.statePath, "utf8"),
      ) as JournalState;
    } catch {
      // first run or a broken file
      return;
    }
    if (previous.clean) return;

    const rebooted = Date.now() - os.uptime() * 1000 > previous.seenAt;
    const reason = previous.stopping
      ? `was killed while stopping on ${previous.stopping}`
      : rebooted
        ? "ended with the host going down"
        : "ended unexpectedly (killed, out of memory or a runtime crash)";
    this.logger.warn(
      `Previous run ${reason}. Last seen ${new Date(previous.seenAt).toISOString()}: ${previous.load}`,
    );
  }
}

function uptime(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return `${hours}h ${minutes}m`;
}
