import { describe, expect, test } from "bun:test";
import { fake } from "@/testing/fake";
import type {
  ModrinthProject,
  ModrinthVersion,
  ServerPluginRecord,
} from "@shared/types/plugins";
import { planDependencies } from "./dependency-planner";

const version = (id: string, game: string, day: number) =>
  fake<ModrinthVersion>({
    id,
    project_id: "api",
    loaders: ["fabric"],
    game_versions: [game],
    date_published: `2026-01-${String(day).padStart(2, "0")}T00:00:00Z`,
  });

const VERSIONS = [
  version("old", "1.20.1", 1),
  version("mid", "1.20.1", 2),
  version("new", "1.20.1", 3),
  version("other", "1.21", 4),
];

function plan(
  wanted: string,
  {
    installed,
    manual,
    available = VERSIONS,
  }: { installed?: string; manual?: boolean; available?: typeof VERSIONS } = {},
) {
  return planDependencies([{ projectId: "api", versionId: wanted }], {
    loaders: ["fabric"],
    gameVersion: "1.20.1",
    getProject: () =>
      Promise.resolve(fake<ModrinthProject>({ id: "api", title: "Api" })),
    getVersion: (id) => Promise.resolve(VERSIONS.find((v) => v.id === id)!),
    listVersions: () => Promise.resolve(available),
    findInstalled: () =>
      Promise.resolve(
        installed ? fake<ServerPluginRecord>({ versionId: installed }) : null,
      ),
    scanManual: () => Promise.resolve({ has: () => !!manual }),
  }).then((planned) => planned.map((item) => item.version.id));
}

describe("planDependencies", () => {
  test("installs a missing dependency", async () => {
    expect(await plan("mid")).toEqual(["mid"]);
  });

  test("leaves a jar added by hand alone", async () => {
    expect(await plan("new", { manual: true })).toEqual([]);
  });

  test("swaps a pin built for another MC version", async () => {
    expect(await plan("other")).toEqual(["new"]);
  });

  test("never downgrades an installed copy", async () => {
    expect(await plan("old", { installed: "new" })).toEqual([]);
  });

  test("upgrades when the pin is newer", async () => {
    expect(await plan("new", { installed: "old" })).toEqual(["new"]);
  });

  test("keeps an installed copy when nothing fits the server", async () => {
    expect(await plan("other", { installed: "other", available: [] })).toEqual(
      [],
    );
  });

  test("replaces a copy built for another MC version", async () => {
    expect(await plan("mid", { installed: "other" })).toEqual(["mid"]);
  });
});
