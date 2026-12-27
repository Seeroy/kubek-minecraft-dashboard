import { getErrorMessage } from "@/core/utils/error";
import { TaskErrorCode } from "@/core/errors/error-codes";
import { IServerPluginsRepository } from "@/modules/database/repositories/server-plugins.repository";
import { ServersRepository } from "@/modules/database/repositories/servers.repository";
import {
  ContentInstaller,
  InstallContext,
} from "@/modules/modrinth/content-installer";
import { resolveDependencies } from "@/modules/modrinth/dependency-resolver";
import { ModrinthClient } from "@/modules/modrinth/modrinth-client.service";
import {
  type ContentUpdate,
  InstalledContentReader,
} from "@/modules/modrinth/installed-content-reader";
import { planDependencies } from "@/modules/modrinth/dependency-planner";
import { ManualJarScanner } from "@/modules/modrinth/manual-jars";
import { pickLatestCompatible } from "@/modules/modrinth/modrinth-mappers";
import { getServerContentPath } from "@/core/utils/serverPath";
import { promises as fs } from "fs";
import { ServerTypesRegistry } from "@/modules/server-types/server-types-registry.service";
import { TasksService } from "@/modules/tasks/tasks.service";
import { BadRequestException, Logger, NotFoundException } from "@nestjs/common";
import {
  InstalledPluginView,
  ModrinthProject,
  ModrinthSearchResponse,
  ModrinthVersion,
  PluginInstallDependencyInput,
  ServerPluginRecord,
} from "@shared/types/plugins";
import { IServer } from "@shared/types/server/server.types";
import { TaskStatus, TaskType } from "@shared/types/task.types";
import { InstallPluginDto } from "./dto/install-plugin.dto";
import {
  ProjectVersionsQueryDto,
  SearchPluginsDto,
} from "./dto/search-plugins.dto";
import { RemovePluginDto, UpdatePluginDto } from "./dto/update-plugin.dto";

/**
 * Read the game version a server runs from its variables, by
 * locating the blueprint variable whose options come from the version list
 */
export function resolveServerGameVersion(
  registry: ServerTypesRegistry,
  server: IServer,
): string | undefined {
  const manifest = registry.get(server.blueprintId)?.manifest;
  const versionVar = manifest?.variables?.find(
    (variable) => variable.options?.from === "versions",
  );
  if (!versionVar) return undefined;
  const value = server.variables[versionVar.key];
  return value != null ? String(value) : undefined;
}

/**
 * Per-kind configuration that turns the generic Modrinth engine into either a
 * plugin manager or a mod manager
 */
export interface ContentEngineConfig {
  loggerName: string;
  projectType: "plugin" | "mod";
  folder: "plugins" | "mods";
  defaultLoaders: string[];
  serverSideRequired: boolean;
  taskTypes: {
    install: TaskType;
    update: TaskType;
    remove: TaskType;
  };
  /** Throw if the given server cannot host this kind of content */
  validateServer: (server: IServer) => void;
  /** Loaders a version must have to go on this server, defaultLoaders when missing */
  loadersFor?: (server: IServer) => string[];
  /**
   * Resolve the server's target game version
   */
  resolveGameVersion?: (server: IServer) => string | undefined;
}

interface InstallTaskOptions {
  serverId: string;
  projectContext: InstallContext;
  dependencies: PluginInstallDependencyInput[];
  existingRecordOverride?: ServerPluginRecord;
}

/**
 * Generic Modrinth content engine shared by the plugin and mod managers
 */
export abstract class ModrinthContentService {
  protected readonly logger: Logger;
  protected readonly installer: ContentInstaller;
  private readonly installedReader: InstalledContentReader;
  private readonly manualJars: ManualJarScanner;
  // Last known updates per server, from the background check or the installed list
  private readonly pendingUpdates = new Map<string, ContentUpdate[]>();
  // Installs of one server run in turn, so two updates can't fetch a dependency twice
  private readonly installQueues = new Map<string, Promise<void>>();

  protected constructor(
    protected readonly serversRepository: ServersRepository,
    protected readonly tasksService: TasksService,
    protected readonly contentRepository: IServerPluginsRepository,
    protected readonly modrinth: ModrinthClient,
    protected readonly config: ContentEngineConfig,
  ) {
    this.logger = new Logger(config.loggerName);
    this.installer = new ContentInstaller(
      config.folder,
      contentRepository,
      tasksService,
    );
    this.manualJars = new ManualJarScanner(modrinth, config.folder);
    this.installedReader = new InstalledContentReader(
      modrinth,
      config.folder,
      config.defaultLoaders,
      this.logger,
    );
  }

  search(dto: SearchPluginsDto): Promise<ModrinthSearchResponse> {
    const facets: string[][] = [[`project_type:${this.config.projectType}`]];
    if (this.config.serverSideRequired) facets.push(["server_side:required"]);
    // Inner facet arrays are OR, so a project for any of the platforms matches
    const loaders = dto.loader ? [dto.loader] : this.config.defaultLoaders;
    facets.push(loaders.map((loader) => `categories:${loader}`));
    dto.categories?.forEach((category) =>
      facets.push([`categories:${category}`]),
    );
    if (dto.gameVersion) facets.push([`versions:${dto.gameVersion}`]);

    return this.modrinth.search({
      query: dto.query,
      limit: dto.limit,
      offset: dto.offset,
      index: dto.index,
      facets,
    });
  }

  getProject(projectIdOrSlug: string): Promise<ModrinthProject> {
    return this.modrinth.getProject(projectIdOrSlug);
  }

  getProjectVersions(
    projectIdOrSlug: string,
    query: ProjectVersionsQueryDto,
  ): Promise<ModrinthVersion[]> {
    const loaders = [...this.config.defaultLoaders];
    if (query.loader) loaders.push(query.loader);
    return this.modrinth.getProjectVersions(projectIdOrSlug, {
      loaders,
      gameVersions: query.gameVersion ? [query.gameVersion] : undefined,
    });
  }

  async listInstalled(serverId: string): Promise<InstalledPluginView[]> {
    const server = this.requireServer(serverId);
    const items = await this.installedReader.read(
      serverId,
      this.contentRepository.findByServer(serverId),
      this.config.resolveGameVersion?.(server),
      this.loadersFor(server),
    );
    this.pendingUpdates.set(
      serverId,
      items.flatMap((item) =>
        item.type === "modrinth" && item.hasUpdate && item.latestVersion
          ? [
              {
                recordId: item.id,
                projectId: item.projectId,
                installedVersionId: item.versionId,
                latestVersionId: item.latestVersion.id,
                title: item.metadata?.title,
              },
            ]
          : [],
      ),
    );
    return items;
  }

  /** Slow update check for the background job, pauses between Modrinth requests */
  async checkUpdates(
    serverId: string,
    pauseMs: number,
  ): Promise<ContentUpdate[]> {
    const server = this.serversRepository.findById(serverId);
    if (!server) return [];
    const records = this.contentRepository.findByServer(serverId);
    const updates = await this.installedReader.findUpdates(
      records,
      this.config.resolveGameVersion?.(server),
      pauseMs,
      this.loadersFor(server),
    );
    this.pendingUpdates.set(serverId, updates);
    return updates;
  }

  /** Known updates that still apply, an updated or removed record drops out */
  async countUpdates(serverId: string): Promise<number> {
    const pending = this.pendingUpdates.get(serverId);
    if (!pending?.length) return 0;
    const records = new Map(
      this.contentRepository.findByServer(serverId).map((r) => [r.id, r]),
    );
    return pending.filter(
      (update) =>
        records.get(update.recordId)?.versionId === update.installedVersionId,
    ).length;
  }

  async installPlugin(
    userId: string,
    dto: InstallPluginDto,
  ): Promise<{ taskId: string }> {
    const server = this.requireServer(dto.serverId);
    const context = await this.prepareInstallContext(
      server,
      dto.projectId,
      dto.versionId,
    );
    const dependencies = await this.collectDependencies(
      server,
      context.version,
      dto.installDependencies ?? false,
      dto.dependencies,
    );
    // Fail before anything is downloaded
    await this.planInstall(server, dependencies);

    const taskId = this.startTask(
      userId,
      this.config.taskTypes.install,
      server,
      { project: context.project, version: context.version.version_number },
      `Preparing to install ${context.project.title}`,
    );

    this.runInBackground(
      taskId,
      TaskErrorCode.CONTENT_INSTALL_FAILED,
      "Failed to install",
      () =>
        this.inTurn(server.id, () =>
          this.executeInstallTask(taskId, {
            serverId: server.id,
            projectContext: context,
            dependencies,
          }),
        ),
    );

    return { taskId };
  }

  async updatePlugin(
    userId: string,
    serverId: string,
    pluginId: string,
    dto: UpdatePluginDto,
  ): Promise<{ taskId: string }> {
    const { record, server } = this.requireRecord(serverId, pluginId);
    const context = await this.prepareInstallContext(
      server,
      record.projectId,
      dto.versionId,
    );
    const dependencies = await this.collectDependencies(
      server,
      context.version,
      dto.reinstall ?? false,
      dto.dependencies,
    );
    await this.planInstall(server, dependencies);

    const taskId = this.startTask(
      userId,
      this.config.taskTypes.update,
      server,
      { project: context.project, version: context.version.version_number },
      `Updating ${context.project.title}`,
    );

    this.runInBackground(
      taskId,
      TaskErrorCode.CONTENT_UPDATE_FAILED,
      "Failed to update",
      () =>
        this.inTurn(server.id, () =>
          this.executeInstallTask(taskId, {
            serverId: server.id,
            projectContext: context,
            dependencies,
            existingRecordOverride: record,
          }),
        ),
    );

    return { taskId };
  }

  async removePlugin(
    userId: string,
    serverId: string,
    pluginId: string,
    dto: RemovePluginDto,
  ): Promise<{ taskId: string }> {
    const { record, server } = this.requireRecord(serverId, pluginId);
    const project = await this.getProject(record.projectId);

    const taskId = this.startTask(
      userId,
      this.config.taskTypes.remove,
      server,
      { project },
      `Removing ${project.title}`,
      10,
    );

    this.runInBackground(
      taskId,
      TaskErrorCode.CONTENT_REMOVE_FAILED,
      "Failed to remove",
      async () => {
        await this.installer.removeRecordWithFile(
          record,
          dto.removeDependants ?? true,
        );
        this.tasksService.updateTask(taskId, {
          status: TaskStatus.SUCCESS,
          progress: 100,
          message: "Removed",
          result: { pluginId: record.id },
        });
      },
    );

    return { taskId };
  }

  private async executeInstallTask(
    taskId: string,
    options: InstallTaskOptions,
  ): Promise<void> {
    const { serverId, projectContext } = options;
    // Planned again, an install ahead in the queue may have brought some in
    const dependencies = await this.planInstall(
      this.requireServer(serverId),
      options.dependencies,
    );

    const mainRecord = await this.installer.installSingle({
      taskId,
      serverId,
      context: projectContext,
      existingRecordOverride: options.existingRecordOverride,
    });

    const installedDependencies: ServerPluginRecord[] = [];
    for (const context of dependencies) {
      installedDependencies.push(
        await this.installer.installSingle({
          taskId,
          serverId,
          context,
          dependencyOf: mainRecord.id,
          suppressProgress: true,
        }),
      );
    }

    this.tasksService.updateTask(taskId, {
      status: TaskStatus.SUCCESS,
      progress: 100,
      message: `Installed ${projectContext.project.title}`,
      result: {
        pluginId: mainRecord.id,
        dependencies: installedDependencies.map((dep) => dep.id),
      },
    });
  }

  private collectDependencies(
    server: IServer,
    version: ModrinthVersion,
    installRequired: boolean,
    explicit?: PluginInstallDependencyInput[],
  ): Promise<PluginInstallDependencyInput[]> {
    return resolveDependencies(version, {
      installRequired,
      explicit,
      latestVersionOf: async (projectId) =>
        pickLatestCompatible(
          await this.compatibleVersions(server, projectId),
          this.loadersFor(server),
          this.config.resolveGameVersion?.(server),
        )?.id,
      onLookupError: (projectId, error) =>
        this.logger.warn(
          `Failed to resolve dependency for project ${projectId}: ${getErrorMessage(error)}`,
        ),
    });
  }

  private loadersFor(server: IServer): string[] {
    return this.config.loadersFor?.(server) ?? this.config.defaultLoaders;
  }

  private compatibleVersions(
    server: IServer,
    projectId: string,
  ): Promise<ModrinthVersion[]> {
    const gameVersion = this.config.resolveGameVersion?.(server);
    return this.modrinth.getProjectVersions(projectId, {
      loaders: this.loadersFor(server),
      gameVersions: gameVersion ? [gameVersion] : undefined,
    });
  }

  private async planInstall(
    server: IServer,
    dependencies: PluginInstallDependencyInput[],
  ): Promise<InstallContext[]> {
    if (dependencies.length === 0) return [];
    const records = this.contentRepository.findByServer(server.id);
    const byProject = new Map(records.map((r) => [r.projectId, r]));
    return planDependencies(dependencies, {
      loaders: this.loadersFor(server),
      gameVersion: this.config.resolveGameVersion?.(server),
      getProject: (id) => this.modrinth.getProject(id),
      getVersion: (id) => this.modrinth.getVersion(id),
      listVersions: (id) => this.compatibleVersions(server, id),
      // A record whose file was deleted by hand counts as missing
      findInstalled: async (id) => {
        const record = byProject.get(id);
        if (!record) return null;
        const path = getServerContentPath(
          server.id,
          this.config.folder,
          record.fileName,
        );
        return fs.access(path).then(
          () => record,
          () => null,
        );
      },
      scanManual: () =>
        this.manualJars.scan(
          server.id,
          new Set(records.map((record) => record.fileName)),
        ),
    });
  }

  private inTurn(serverId: string, work: () => Promise<void>): Promise<void> {
    const previous = this.installQueues.get(serverId) ?? Promise.resolve();
    const next = previous.then(work, work);
    this.installQueues.set(serverId, next);
    return next;
  }

  private async prepareInstallContext(
    server: IServer,
    projectIdOrSlug: string,
    versionId: string,
  ): Promise<InstallContext> {
    const project = await this.modrinth.getProject(projectIdOrSlug);
    const version = await this.modrinth.getVersion(versionId);
    if (version.project_id !== project.id) {
      throw new BadRequestException(
        `Version ${version.id} does not belong to project ${project.id}`,
      );
    }
    // Otherwise a Paper plugin could land in mods/ of a Quilt server
    const loaders = this.loadersFor(server);
    if (!version.loaders.some((loader) => loaders.includes(loader))) {
      throw new BadRequestException(
        `${project.title} ${version.version_number} runs on ${version.loaders.join(", ") || "no loader"}, this server takes ${loaders.join(", ")}`,
      );
    }
    // Plugins often run on newer versions than they list, the user may pick one
    const gameVersion = this.config.resolveGameVersion?.(server);
    if (
      this.config.projectType === "mod" &&
      gameVersion &&
      !version.game_versions.includes(gameVersion)
    ) {
      throw new BadRequestException(
        `${project.title} ${version.version_number} is not built for Minecraft ${gameVersion}`,
      );
    }
    return { project, version };
  }

  private requireServer(serverId: string): IServer {
    const server = this.serversRepository.findById(serverId);
    if (!server) throw new NotFoundException("Server not found");
    this.config.validateServer(server);
    return server;
  }

  private requireRecord(
    serverId: string,
    recordId: string,
  ): { record: ServerPluginRecord; server: IServer } {
    const record = this.contentRepository.findById(recordId);
    if (!record) throw new NotFoundException("Record not found");
    if (record.serverId !== serverId) {
      throw new NotFoundException("Record not found on this server");
    }
    return { record, server: this.requireServer(record.serverId) };
  }

  private startTask(
    userId: string,
    type: TaskType,
    server: IServer,
    { project, version }: { project: ModrinthProject; version?: string },
    message: string,
    progress = 5,
  ): string {
    const taskId = this.tasksService.createTask(
      type,
      {
        serverId: server.id,
        serverName: server.name,
        pluginId: project.id,
        pluginName: project.title,
        versionName: version,
      },
      userId,
    );
    this.tasksService.updateTask(taskId, {
      status: TaskStatus.RUNNING,
      progress,
      message,
    });
    return taskId;
  }

  private runInBackground(
    taskId: string,
    code: TaskErrorCode,
    fallback: string,
    work: () => Promise<void>,
  ): void {
    void work().catch((error: any) => {
      this.logger.error(`${fallback} (task ${taskId})`, error?.stack || error);
      this.tasksService.updateTask(taskId, {
        status: TaskStatus.FAILED,
        error: { code, message: error?.message ?? fallback },
      });
    });
  }
}
