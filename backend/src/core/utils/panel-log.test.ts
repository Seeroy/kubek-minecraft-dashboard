import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import fs from "fs";
import os from "os";
import path from "path";
import { PanelLog } from "./panel-log";

let dir: string;
const read = (name: string) => fs.readFileSync(path.join(dir, name), "utf8");

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "kubek-log-"));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("PanelLog", () => {
  test("writes nothing before open", async () => {
    await new PanelLog().write("info", "lost");
    expect(fs.readdirSync(dir)).toEqual([]);
  });

  test("strips colors and bot tokens", async () => {
    const log = new PanelLog();
    await log.open(dir);
    await log.write("error", "\u001b[31mGET /bot123:AbC-d_1/getMe\u001b[0m");
    expect(read("kubek.log")).toContain("ERROR GET /bot***/getMe\n");
  });

  test("rotates by size and keeps order", async () => {
    const log = new PanelLog(60);
    await log.open(dir);
    for (const word of ["one", "two", "three", "four"]) {
      void log.write("info", word);
    }
    await log.write("info", "five");

    expect(fs.readdirSync(dir).sort()).toEqual([
      "kubek.log",
      "kubek.log.1",
      "kubek.log.2",
    ]);
    expect(read("kubek.log")).toContain("five");
    expect(read("kubek.log.1")).toContain("four");
  });
});
