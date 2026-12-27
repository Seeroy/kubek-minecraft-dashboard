import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { fake } from "@/testing/fake";
import type { ModrinthProject } from "@shared/types/plugins";
import { createHash } from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { ManualJarScanner } from "./manual-jars";
import type { ModrinthClient } from "./modrinth-client.service";

let cwd: string;
let root: string;
let mods: string;

beforeEach(() => {
  cwd = process.cwd();
  root = fs.mkdtempSync(path.join(os.tmpdir(), "kubek-jars-"));
  process.chdir(root);
  mods = path.join(root, "servers", "s1", "mods");
  fs.mkdirSync(mods, { recursive: true });
});

afterEach(() => {
  process.chdir(cwd);
  fs.rmSync(root, { recursive: true, force: true });
});

// A zip with one stored entry, enough for the reader
function jar(name: string, content: string): Buffer {
  const file = Buffer.from(name);
  const data = Buffer.from(content);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(file.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(file.length, 28);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt32LE(46 + file.length, 12);
  end.writeUInt32LE(30 + file.length + data.length, 16);
  return Buffer.concat([local, file, data, central, file, end]);
}

const project = (id: string, slug: string) =>
  fake<ModrinthProject>({ id, slug, title: slug });

describe("ManualJarScanner", () => {
  test("matches by hash first and by mod id for unknown builds", async () => {
    const known = jar("fabric.mod.json", '{"id":"ignored"}');
    fs.writeFileSync(path.join(mods, "known.jar"), known);
    fs.writeFileSync(
      path.join(mods, "local.jar"),
      jar("fabric.mod.json", '{"id":"cloth-config"}'),
    );
    const sha1 = createHash("sha1").update(known).digest("hex");
    const scanner = new ManualJarScanner(
      fake<ModrinthClient>({
        getVersionsByHashes: () =>
          Promise.resolve({ [sha1]: { project_id: "p-known" } } as never),
      }),
      "mods",
    );

    const found = await scanner.scan("s1", new Set());

    expect(found.has(project("p-known", "a"))).toBe(true);
    expect(found.has(project("x", "cloth-config"))).toBe(true);
    expect(found.has(project("y", "ignored"))).toBe(false);
  });

  test("still reads ids when Modrinth is down", async () => {
    fs.writeFileSync(
      path.join(mods, "vault.jar"),
      jar("plugin.yml", "name: Vault\n"),
    );
    const scanner = new ManualJarScanner(
      fake<ModrinthClient>({
        getVersionsByHashes: () => Promise.reject(new Error("down")),
      }),
      "mods",
    );

    const found = await scanner.scan("s1", new Set());

    expect(found.has(project("x", "vault"))).toBe(true);
  });
});
