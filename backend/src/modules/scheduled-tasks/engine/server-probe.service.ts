import { CompanionService } from "@/modules/companion/companion.service";
import { ServersRepository } from "@/modules/database/repositories/servers.repository";
import { InstancesRegistry } from "@/modules/instances/instances.registry";
import { ProcessStatsService } from "@/modules/metrics-history/services/process-stats.service";
import { Injectable } from "@nestjs/common";
import { MetricKind } from "@shared/types/scheduler.types";
import type { ServerProbe } from "./conditions";
import type { TemplateVars } from "./templating";

const MB = 1024 * 1024;

/** Live server numbers, Companion first, query as a fallback */
@Injectable()
export class ServerProbeService {
  constructor(
    private readonly servers: ServersRepository,
    private readonly instances: InstancesRegistry,
    private readonly companion: CompanionService,
    private readonly processStats: ProcessStatsService,
  ) {}

  probe(serverId: string): ServerProbe {
    return {
      status: () => this.servers.findById(serverId)?.status ?? null,
      metric: (kind) => this.metric(serverId, kind),
      playerOnline: (name) => this.playerOnline(serverId, name),
      companionConnected: () => this.companion.isConnected(serverId),
    };
  }

  async metric(serverId: string, kind: MetricKind): Promise<number | null> {
    const stats = this.companion.liveStats(serverId);
    const runtime = this.instances.getByServerId(serverId)?.runtime;
    switch (kind) {
      case MetricKind.PLAYERS_ONLINE: {
        const online = stats?.online ?? runtime?.playersOnline;
        if (online !== undefined) return online;
        // A stopped server has nobody on it
        return this.instances.getByServerId(serverId)?.isRunning() ? null : 0;
      }
      case MetricKind.TPS:
        return stats?.tps?.[0] ?? null;
      case MetricKind.MSPT:
        return stats?.mspt?.avg ?? null;
      case MetricKind.HEAP_PERCENT:
        return stats?.jvm.heapMax ? (stats.jvm.heapUsed / stats.jvm.heapMax) * 100 : null;
      case MetricKind.CPU_PERCENT: {
        const own = await this.process(serverId);
        return own?.cpu ?? runtime?.cpuPercent ?? null;
      }
      case MetricKind.RAM_MB: {
        const own = await this.process(serverId);
        if (own) return Math.round(own.memoryBytes / MB);
        return runtime?.memoryUsedMb ?? null;
      }
    }
  }

  playerOnline(serverId: string, name: string): boolean | null {
    const wanted = name.trim().toLowerCase();
    const stats = this.companion.liveStats(serverId);
    if (stats) return stats.players.some((p) => p.name.toLowerCase() === wanted);
    const list = this.instances.getByServerId(serverId)?.runtime?.playersList;
    if (list?.length) return list.some((p) => p.toLowerCase() === wanted);
    return null;
  }

  /** Variables every run gets, server name and live numbers */
  baseVars(serverId: string): TemplateVars {
    const server = this.servers.findById(serverId);
    const stats = this.companion.liveStats(serverId);
    const runtime = this.instances.getByServerId(serverId)?.runtime;
    const tps = stats?.tps?.[0];
    return {
      server: server?.name ?? serverId,
      serverId,
      online: String(stats?.online ?? runtime?.playersOnline ?? 0),
      maxPlayers: stats ? String(stats.maxPlayers) : "",
      tps: tps !== undefined ? tps.toFixed(1) : "",
    };
  }

  private async process(serverId: string) {
    if (!this.processStats.isEnabled()) return null;
    try {
      const all = await this.processStats.collect();
      return all.find((s) => s.serverId === serverId) ?? null;
    } catch {
      return null;
    }
  }
}
