import { isRealInside } from "@/core/utils/paths";
import type { Response } from "express";
import { promises as fs } from "fs";
import { extname, join, resolve } from "path";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
};

// A sandboxed page has no storage and would throw on the first access
const STORAGE_SHIM = `<script>for (const name of ["localStorage", "sessionStorage"]) {
  const data = new Map();
  Object.defineProperty(window, name, { value: {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
    clear: () => data.clear(),
    key: (i) => [...data.keys()][i] ?? null,
    get length() { return data.size; },
  } });
}</script>`;

/**
 * The files belong to the server folder, anyone who can write there controls
 * them. The sandbox keeps their scripts away from the panel origin
 */
export function secureMapHeaders(res: Response): void {
  res.setHeader("Content-Security-Policy", "sandbox allow-scripts");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  // The sandboxed page has an opaque origin, its own fetches are cross origin
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "private, no-cache");
}

async function readInside(root: string, path: string): Promise<Buffer | null> {
  if (!(await isRealInside(root, path))) return null;
  return fs.readFile(path).catch(() => null);
}

/** Send a file of the web root, false when there is none */
export async function sendMapFile(
  res: Response,
  root: string,
  relative: string,
): Promise<boolean> {
  const path = resolve(join(root, relative || "index.html"));
  const type = TYPES[extname(path).toLowerCase()] ?? "application/octet-stream";

  let body = await readInside(root, path);
  if (!body) {
    // BlueMap stores tiles and textures gzipped, under the plain name
    body = await readInside(root, `${path}.gz`);
    if (!body) return false;
    res.setHeader("Content-Encoding", "gzip");
  }
  if (path === resolve(root, "index.html")) {
    body = Buffer.from(
      body.toString("utf8").replace("<head>", `<head>${STORAGE_SHIM}`),
    );
  }
  res.type(type).send(body);
  return true;
}
