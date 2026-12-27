import { BadRequestException } from "@nestjs/common";
import type {
  ModrinthProject,
  ModrinthVersion,
  PluginInstallDependencyInput,
  ServerPluginRecord,
} from "@shared/types/plugins";
import type { InstallContext } from "./content-installer";
import type { ManualContent } from "./manual-jars";
import { isVersionCompatible, pickLatestCompatible } from "./modrinth-mappers";

export interface DependencyPlanOptions {
  loaders: string[];
  gameVersion?: string;
  getProject: (projectId: string) => Promise<ModrinthProject>;
  getVersion: (versionId: string) => Promise<ModrinthVersion>;
  /** Versions of a project already filtered for the server */
  listVersions: (projectId: string) => Promise<ModrinthVersion[]>;
  /** Record of an installed project whose file is still there */
  findInstalled: (projectId: string) => Promise<ServerPluginRecord | null>;
  /** Scanned only when some dependency has no record */
  scanManual: () => Promise<ManualContent>;
}

/**
 * Turn requested dependencies into the downloads the server really needs:
 * installed copies stay, nothing is downgraded, every pick fits the server
 */
export async function planDependencies(
  requested: PluginInstallDependencyInput[],
  options: DependencyPlanOptions,
): Promise<InstallContext[]> {
  const { loaders, gameVersion } = options;
  const fits = (version: ModrinthVersion) =>
    isVersionCompatible(version, loaders, gameVersion);
  const planned: InstallContext[] = [];
  const seen = new Set<string>();
  let manual: Promise<ManualContent> | undefined;

  for (const { projectId, versionId } of requested) {
    if (seen.has(projectId)) continue;
    seen.add(projectId);

    const project = await options.getProject(projectId);
    const record = await options.findInstalled(project.id);
    if (!record && (await (manual ??= options.scanManual())).has(project)) {
      continue;
    }

    const wanted = await options.getVersion(versionId);
    if (wanted.project_id !== project.id) {
      throw new BadRequestException(
        `Version ${wanted.id} does not belong to project ${project.id}`,
      );
    }

    if (record) {
      if (record.versionId === wanted.id && fits(wanted)) continue;
      // A version gone from Modrinth can't be judged, leave the file alone
      const current = await options
        .getVersion(record.versionId)
        .catch(() => null);
      if (!current) continue;
      const newer =
        fits(wanted) &&
        Date.parse(wanted.date_published) > Date.parse(current.date_published);
      if (fits(current) && !newer) continue;
    }

    const version = fits(wanted)
      ? wanted
      : pickLatestCompatible(
          await options.listVersions(project.id),
          loaders,
          gameVersion,
        );
    if (!version) {
      // What already sits there is better than a failed update
      if (record) continue;
      throw new BadRequestException(
        `${project.title}, a required dependency, has no build for ${[gameVersion, loaders.join("/")].filter(Boolean).join(" ")}`,
      );
    }
    planned.push({ project, version });
  }

  return planned;
}
