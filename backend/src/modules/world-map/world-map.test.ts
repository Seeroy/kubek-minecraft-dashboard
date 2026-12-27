import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import express from "express";
import fs from "fs";
import type { Server } from "http";
import type { AddressInfo } from "net";
import os from "os";
import path from "path";
import { gzipSync } from "zlib";
import {
  acceptDownload,
  hasBlueMapJar,
  isRendered,
  readDownloadAccepted,
  webPort,
  webRoot,
} from "./bluemap-files";
import { secureMapHeaders, sendMapFile } from "./map-response";
import { MapTickets } from "./map-tickets";

let dir: string;
let http: Server | null = null;

beforeEach(() => {
  dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "kubek-map-")));
});

afterEach(() => {
  http?.close();
  http = null;
  fs.rmSync(dir, { recursive: true, force: true });
});

function write(file: string, content: string | Buffer): void {
  const full = path.join(dir, file);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

describe("BlueMap files", () => {
  test("finds the plugin or mod jar", async () => {
    expect(await hasBlueMapJar(dir)).toBe(false);
    write("mods/bluemap-5.7-fabric.jar", "");
    expect(await hasBlueMapJar(dir)).toBe(true);
  });

  test("reads and sets the download consent", async () => {
    expect(await readDownloadAccepted(dir)).toBeNull();
    write(
      "plugins/BlueMap/core.conf",
      "# accept\naccept-download: false\ndata: x\n",
    );

    expect(await readDownloadAccepted(dir)).toBe(false);
    expect(await acceptDownload(dir)).toBe(true);
    expect(await readDownloadAccepted(dir)).toBe(true);
    expect(
      fs.readFileSync(path.join(dir, "plugins/BlueMap/core.conf"), "utf8"),
    ).toContain("data: x");
  });

  test("takes the web root and port from the configs", async () => {
    write("config/bluemap/core.conf", "accept-download: true\n");
    write("config/bluemap/webapp.conf", 'webroot: "web/map"\n');
    write("config/bluemap/webserver.conf", "port: 8123\n");

    expect(await webRoot(dir)).toBe(path.join(dir, "web/map"));
    expect(await webPort(dir)).toBe(8123);
  });

  test("refuses a web root outside the server folder", async () => {
    write("plugins/BlueMap/core.conf", "accept-download: true\n");
    write("plugins/BlueMap/webapp.conf", 'webroot: "../../"\n');

    expect(await webRoot(dir)).toBeNull();
  });

  test("is rendered once a map has data", async () => {
    write("bluemap/web/index.html", "<head></head>");
    const root = path.join(dir, "bluemap/web");
    expect(await isRendered(root)).toBe(false);

    write("bluemap/web/maps/world/settings.json", "{}");
    expect(await isRendered(root)).toBe(true);
  });
});

describe("map files over HTTP", () => {
  async function serve(root: string): Promise<string> {
    const app = express();
    app.use(async (req, res) => {
      secureMapHeaders(res);
      if (!(await sendMapFile(res, root, req.path.slice(1)))) {
        res.status(404).end();
      }
    });
    http = app.listen(0);
    await new Promise((resolve) => http!.once("listening", resolve));
    return `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
  }

  test("sandboxes the page and gives it in-memory storage", async () => {
    write("web/index.html", "<html><head></head></html>");
    const response = await fetch(await serve(path.join(dir, "web")));

    expect(response.headers.get("content-security-policy")).toBe(
      "sandbox allow-scripts",
    );
    expect(await response.text()).toContain("localStorage");
  });

  test("serves gzipped files under their plain name", async () => {
    write("web/maps/w/textures.json.gz", gzipSync('{"a":1}'));
    const url = await serve(path.join(dir, "web"));
    const response = await fetch(`${url}/maps/w/textures.json`);

    expect(response.headers.get("content-type")).toContain("application/json");
    expect(await response.json()).toEqual({ a: 1 });
  });

  test("never leaves the web root", async () => {
    write("web/index.html", "ok");
    write("secret.txt", "panel only");
    fs.symlinkSync(dir, path.join(dir, "web", "out"));
    const root = path.join(dir, "web");
    const url = await serve(root);

    expect((await fetch(`${url}/out/secret.txt`)).status).toBe(404);
    expect((await fetch(`${url}/..%2Fsecret.txt`)).status).toBe(404);
  });
});

describe("map tickets", () => {
  test("expires after an hour without use", () => {
    const tickets = new MapTickets();
    const id = tickets.issue({ userId: "u", serverId: "s" }, 0);

    expect(tickets.resolve(id, 3_500_000)?.serverId).toBe("s");
    expect(tickets.resolve(id, 7_000_000)?.serverId).toBe("s");
    expect(tickets.resolve(id, 11_000_000)).toBeNull();
    expect(tickets.resolve("nope", 0)).toBeNull();
  });
});
