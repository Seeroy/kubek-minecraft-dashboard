import { isRealInside } from "@/core/utils/paths";
import { promises as fs } from "fs";
import { join, resolve } from "path";

// Plugins keep configs next to the jar, mods in config/
const CONFIG_DIRS = [join("plugins", "BlueMap"), join("config", "bluemap")];
const DEFAULT_WEBROOT = "bluemap/web";
const DEFAULT_WEB_PORT = 8100;

const JAR = /^bluemap[-_.].*\.jar$/i;
const ACCEPT_LINE = /^(\s*accept-download\s*[:=]\s*)(true|false)/m;

const readText = (path: string) => fs.readFile(path, "utf8").catch(() => null);

export async function hasBlueMapJar(serverDir: string): Promise<boolean> {
  for (const folder of ["plugins", "mods"]) {
    const names = await fs
      .readdir(join(serverDir, folder))
      .catch(() => [] as string[]);
    if (names.some((name) => JAR.test(name))) return true;
  }
  return false;
}

async function findConfigDir(serverDir: string): Promise<string | null> {
  for (const dir of CONFIG_DIRS) {
    const full = join(serverDir, dir);
    if ((await readText(join(full, "core.conf"))) !== null) return full;
  }
  return null;
}

/** null while BlueMap has not written its config */
export async function readDownloadAccepted(
  serverDir: string,
): Promise<boolean | null> {
  const dir = await findConfigDir(serverDir);
  if (!dir) return null;
  const match = ACCEPT_LINE.exec(
    (await readText(join(dir, "core.conf"))) ?? "",
  );
  return match?.[2] === "true";
}

export async function acceptDownload(serverDir: string): Promise<boolean> {
  const dir = await findConfigDir(serverDir);
  if (!dir) return false;
  // The config folder could be a link leading out of the server
  const path = join(dir, "core.conf");
  if (!(await isRealInside(serverDir, path))) return false;
  const text = await fs.readFile(path, "utf8");
  const next = ACCEPT_LINE.test(text)
    ? text.replace(ACCEPT_LINE, "$1true")
    : `${text}\naccept-download: true\n`;
  await fs.writeFile(path, next);
  return true;
}

async function readSetting(
  serverDir: string,
  file: string,
  key: string,
): Promise<string | null> {
  const dir = await findConfigDir(serverDir);
  const text = dir && (await readText(join(dir, file)));
  if (!text) return null;
  const match = new RegExp(`^\\s*${key}\\s*[:=]\\s*"?([^"\\r\\n#]+)`, "m").exec(
    text,
  );
  return match?.[1]?.trim() ?? null;
}

/** Folder of the web app, always inside the server folder */
export async function webRoot(serverDir: string): Promise<string | null> {
  const value =
    (await readSetting(serverDir, "webapp.conf", "webroot")) ?? DEFAULT_WEBROOT;
  const root = resolve(serverDir, value);
  return (await isRealInside(serverDir, root, true)) ? root : null;
}

/** Port of the web server inside the running plugin */
export async function webPort(serverDir: string): Promise<number> {
  const value = await readSetting(serverDir, "webserver.conf", "port");
  return Number(value) || DEFAULT_WEB_PORT;
}

/** The web app is unpacked and at least one map has its settings */
export async function isRendered(root: string): Promise<boolean> {
  const exists = (path: string) =>
    fs.stat(join(root, path)).then(
      () => true,
      () => false,
    );
  if (!(await exists("index.html"))) return false;
  const maps = await fs.readdir(join(root, "maps")).catch(() => [] as string[]);
  for (const map of maps) {
    // Gzipped or not depends on the storage settings
    if (await exists(join("maps", map, "settings.json"))) return true;
    if (await exists(join("maps", map, "textures.json.gz"))) return true;
    if (await exists(join("maps", map, "textures.json"))) return true;
  }
  return false;
}
