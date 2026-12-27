import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import type { ServersRepository } from "@/modules/database/repositories/servers.repository";
import type { InstancesRegistry } from "@/modules/instances/instances.registry";
import type { ProcessStatsService } from "@/modules/metrics-history/services/process-stats.service";
import { fake } from "@/testing/fake";
import { Logger } from "@nestjs/common";
import fs from "fs";
import os from "os";
import path from "path";
import { PanelJournalService } from "./panel-journal.service";

let cwd: string;
let root: string;
const state = () =>
  JSON.parse(
    fs.readFileSync(path.join(root, "logs", "kubek.state.json"), "utf8"),
  ) as { clean: boolean; stopping?: string; load: string };

beforeEach(() => {
  cwd = process.cwd();
  root = fs.mkdtempSync(path.join(os.tmpdir(), "kubek-journal-"));
  process.chdir(root);
});

afterEach(() => {
  process.chdir(cwd);
  fs.rmSync(root, { recursive: true, force: true });
});

const journal = () =>
  new PanelJournalService(
    fake<ServersRepository>({
      findById: () => ({ name: "Survival" }) as never,
    }),
    fake<InstancesRegistry>({
      findAll: () => [{ serverId: "s1", isRunning: () => true } as never],
    }),
    fake<ProcessStatsService>({ collect: () => Promise.resolve([]) }),
  );

async function warningsOfNextStart(): Promise<string[]> {
  const warn = spyOn(Logger.prototype, "warn").mockImplementation(() => {});
  const next = journal();
  await next.onModuleInit();
  next.onModuleDestroy();
  const messages = warn.mock.calls.map((call) => String(call[0]));
  warn.mockRestore();
  return messages;
}

describe("PanelJournalService", () => {
  test("a clean stop is not reported", async () => {
    const run = journal();
    await run.onModuleInit();
    run.onModuleDestroy();
    await run.beforeApplicationShutdown("SIGTERM");
    await run.onApplicationShutdown();

    expect(state()).toMatchObject({ clean: true, stopping: "SIGTERM" });
    expect(await warningsOfNextStart()).toEqual([]);
  });

  test("a killed run is reported with its last load", async () => {
    const run = journal();
    await run.onModuleInit();
    run.onModuleDestroy();

    const [message] = await warningsOfNextStart();

    expect(message).toContain("ended unexpectedly");
    expect(message).toContain("running: Survival");
  });

  test("a kill during the stop names the signal", async () => {
    const run = journal();
    await run.onModuleInit();
    run.onModuleDestroy();
    await run.beforeApplicationShutdown("SIGINT");

    const [message] = await warningsOfNextStart();

    expect(message).toContain("killed while stopping on SIGINT");
  });
});
