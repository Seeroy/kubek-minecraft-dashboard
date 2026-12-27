import { hashFile } from "@/core/utils/hashFile";
import { runPool } from "@/core/utils/run-pool";
import { getSafeServerPath } from "@/core/utils/serverPath";
import { readZipEntries } from "@/core/utils/zip-entry";
import type {
  ModrinthProject,
  ModrinthVersionFilesResponse,
} from "@shared/types/plugins";
import { promises as fs } from "fs";
import { join } from "path";
import { parse } from "yaml";
import type { ModrinthClient } from "./modrinth-client.service";

const MAX_DESCRIPTOR_BYTES = 256 * 1024;
// Disk bound work, more lanes only fight each other
const SCAN_CONCURRENCY = 4;
const DESCRIPTORS = [
  "fabric.mod.json",
  "quilt.mod.json",
  "plugin.yml",
  "paper-plugin.yml",
];

/** The fields we read, every descriptor has its own subset */
interface Descriptor {
  id?: unknown;
  name?: unknown;
  provides?: unknown;
  quilt_loader?: { id?: unknown };
}

/** What the hand dropped jars of a content folder already provide */
export interface ManualContent {
  has: (project: ModrinthProject) => boolean;
}

interface JarInfo {
  // size and mtime, a replaced file is read again
  stamp: string;
  sha1: string;
  /** Read only for jars Modrinth doesn't know */
  ids?: string[];
}

const normalize = (value: string) =>
  value.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Mod ids or the plugin name a jar declares */
async function declaredIds(jarPath: string): Promise<string[]> {
  const entries = await readZipEntries(
    jarPath,
    DESCRIPTORS,
    MAX_DESCRIPTOR_BYTES,
  );
  const read = (name: string): Descriptor | null => {
    try {
      // yaml reads JSON too
      return parse(
        entries.get(name)?.toString("utf8") ?? "",
      ) as Descriptor | null;
    } catch {
      return null;
    }
  };
  const [fabric, quilt, plugin, paper] = DESCRIPTORS.map(read);
  return [
    fabric?.id,
    ...(Array.isArray(fabric?.provides) ? fabric.provides : []),
    quilt?.quilt_loader?.id,
    plugin?.name,
    paper?.name,
  ]
    .filter((id): id is string => typeof id === "string")
    .map(normalize);
}

/**
 * Identifies jars without a record, by file hash on Modrinth and by the ids
 * inside for builds Modrinth does not know. Unchanged files are read once
 */
export class ManualJarScanner {
  private readonly cache = new Map<string, Map<string, JarInfo>>();

  constructor(
    private readonly modrinth: ModrinthClient,
    private readonly folder: string,
  ) {}

  async scan(
    serverId: string,
    managedFiles: Set<string>,
  ): Promise<ManualContent> {
    const dir = getSafeServerPath(serverId, this.folder);
    const names = await fs.readdir(dir).catch(() => [] as string[]);
    const previous = this.cache.get(dir);
    // Rebuilt every time so removed files drop out
    const jars = new Map<string, JarInfo>();

    await runPool(
      names.filter((n) => n.endsWith(".jar") && !managedFiles.has(n)),
      SCAN_CONCURRENCY,
      async (name) => {
        try {
          const path = join(dir, name);
          const stat = await fs.stat(path);
          if (!stat.isFile()) return;
          const stamp = `${stat.size}:${stat.mtimeMs}`;
          const cached = previous?.get(path);
          jars.set(
            path,
            cached?.stamp === stamp
              ? cached
              : { stamp, sha1: (await hashFile(path, ["sha1"])).sha1 },
          );
        } catch {
          // unreadable or gone, nothing to match
        }
      },
    );
    this.cache.set(dir, jars);

    // Ids still match when Modrinth is unreachable
    const known = await this.modrinth
      .getVersionsByHashes(
        [...jars.values()].map((jar) => jar.sha1),
        "sha1",
      )
      .catch((): ModrinthVersionFilesResponse => ({}));

    const projectIds = new Set<string>();
    const unknown: [string, JarInfo][] = [];
    for (const [path, jar] of jars) {
      const version = known[jar.sha1];
      if (version) projectIds.add(version.project_id);
      else unknown.push([path, jar]);
    }

    const ids = new Set<string>();
    await runPool(unknown, SCAN_CONCURRENCY, async ([path, jar]) => {
      jar.ids ??= await declaredIds(path).catch(() => []);
      for (const id of jar.ids) ids.add(id);
    });

    return {
      has: (project) =>
        projectIds.has(project.id) ||
        ids.has(normalize(project.slug ?? "")) ||
        ids.has(normalize(project.title)),
    };
  }
}
