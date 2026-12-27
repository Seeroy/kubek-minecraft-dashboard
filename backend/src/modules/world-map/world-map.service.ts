import { getServerPath } from "@/core/utils/serverPath";
import { AccountsService } from "@/modules/accounts/accounts.service";
import { ServersRepository } from "@/modules/database/repositories/servers.repository";
import { ModsService } from "@/modules/mods/mods.service";
import {
  type ModrinthContentService,
  resolveServerGameVersion,
} from "@/modules/plugins/modrinth-content.service";
import { PluginsService } from "@/modules/plugins/plugins.service";
import { ServerTypesRegistry } from "@/modules/server-types/server-types-registry.service";
import { ServersService } from "@/modules/servers/servers.service";
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { AccessArea } from "@shared/access/areas";
import { canOnServer } from "@shared/access/can";
import type { IServer } from "@shared/types/server/server.types";
import type { WorldMapStatus } from "@shared/types/world-map.types";
import {
  acceptDownload,
  hasBlueMapJar,
  isRendered,
  readDownloadAccepted,
  webPort,
  webRoot,
} from "./bluemap-files";
import { MapTickets } from "./map-tickets";

const PROJECT = "bluemap";
const LIVE_FILE = /^maps\/[\w-]+\/live\/(players|markers)\.json$/;
const LIVE_TIMEOUT_MS = 2000;

/** World map of a server, rendered by the BlueMap plugin or mod */
@Injectable()
export class WorldMapService {
  private readonly tickets = new MapTickets();

  constructor(
    private readonly serversRepo: ServersRepository,
    private readonly servers: ServersService,
    private readonly registry: ServerTypesRegistry,
    private readonly plugins: PluginsService,
    private readonly mods: ModsService,
    private readonly accounts: AccountsService,
  ) {}

  async status(serverId: string): Promise<WorldMapStatus> {
    const server = this.requireServer(serverId);
    const running = this.servers.getInstance(serverId).isRunning();
    return { state: await this.state(server), running };
  }

  async install(userId: string, serverId: string): Promise<{ taskId: string }> {
    const server = this.requireServer(serverId);
    const engine = this.engine(server);
    if (!engine) {
      throw new BadRequestException("This server type can't run BlueMap");
    }
    const project = await engine.getProject(PROJECT);
    const versions = await engine.getProjectVersions(project.id, {
      gameVersion: resolveServerGameVersion(this.registry, server),
    });
    const version =
      versions.find((v) => v.version_type === "release") ?? versions[0];
    if (!version) {
      throw new BadRequestException("BlueMap has no build for this version");
    }
    return engine.installPlugin(userId, {
      serverId,
      projectId: project.id,
      versionId: version.id,
      installDependencies: true,
    });
  }

  /** The user agreed to BlueMap downloading the client jar from Mojang */
  async accept(serverId: string): Promise<WorldMapStatus> {
    this.requireServer(serverId);
    if (!(await acceptDownload(getServerPath(serverId)))) {
      throw new BadRequestException("BlueMap has no config yet");
    }
    const instance = this.servers.getInstance(serverId);
    if (instance.isRunning()) instance.input("bluemap reload");
    return this.status(serverId);
  }

  /** Path of the map page, readable without a header for a while */
  openTicket(userId: string, serverId: string): string {
    this.requireServer(serverId);
    return this.tickets.issue({ userId, serverId });
  }

  /** Web root behind a ticket, null when it no longer grants access */
  async ticketRoot(
    ticketId: string,
  ): Promise<{ serverId: string; root: string } | null> {
    const ticket = this.tickets.resolve(ticketId);
    if (!ticket) return null;
    // Rights may be revoked after the ticket was issued
    const user = this.accounts.findById(ticket.userId);
    const { serverId } = ticket;
    if (!canOnServer(user, AccessArea.FILES, "read", serverId)) return null;
    if (!this.serversRepo.findById(serverId)) return null;
    const root = await webRoot(getServerPath(serverId));
    return root ? { serverId, root } : null;
  }

  /**
   * Player positions live in the running plugin only, ask its web server.
   * null when the path is not live data or nothing answers
   */
  async live(serverId: string, path: string): Promise<string | null> {
    if (!LIVE_FILE.test(path)) return null;
    if (!this.servers.getInstance(serverId).isRunning()) return null;
    const port = await webPort(getServerPath(serverId));
    try {
      const response = await fetch(`http://127.0.0.1:${port}/${path}`, {
        signal: AbortSignal.timeout(LIVE_TIMEOUT_MS),
      });
      return response.ok ? await response.text() : null;
    } catch {
      return null;
    }
  }

  private async state(server: IServer): Promise<WorldMapStatus["state"]> {
    if (!this.engine(server)) return "unsupported";
    const dir = getServerPath(server.id);
    const root = await webRoot(dir);
    // A rendered map stays viewable after the jar is gone
    if (root && (await isRendered(root))) return "ready";
    if (!(await hasBlueMapJar(dir))) return "not_installed";
    const accepted = await readDownloadAccepted(dir);
    if (accepted === null) return "needs_start";
    return accepted ? "rendering" : "needs_consent";
  }

  private engine(server: IServer): ModrinthContentService | null {
    const features =
      this.registry.get(server.blueprintId)?.manifest.features ?? [];
    if (features.includes("plugins:modrinth")) return this.plugins;
    if (features.includes("mods:fabric")) return this.mods;
    return null;
  }

  private requireServer(serverId: string): IServer {
    const server = this.serversRepo.findById(serverId);
    if (!server) throw new NotFoundException("Server not found");
    return server;
  }
}
