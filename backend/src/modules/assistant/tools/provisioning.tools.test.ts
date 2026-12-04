import { UsersRepository } from "@/modules/database/repositories/users.repository";
import { ServersRepository } from "@/modules/database/repositories/servers.repository";
import type { JavaService } from "@/modules/java/java.service";
import type { DockerService } from "@/modules/server-types/runtime/docker.service";
import type { ServerTypesRegistry } from "@/modules/server-types/server-types-registry.service";
import type { VersionResolverService } from "@/modules/server-types/versions/version-resolver.service";
import type { ServersService } from "@/modules/servers/servers.service";
import type { TasksService } from "@/modules/tasks/tasks.service";
import { fake } from "@/testing/fake";
import { sqliteProvider } from "@/testing/sqlite";
import { testUser } from "@/testing/user";
import { beforeEach, describe, expect, test } from "bun:test";
import { ServerStatus } from "@shared/types/server/server.types";
import { type ITask, TaskStatus, TaskType } from "@shared/types/task.types";
import type { IUser } from "@shared/types/user.types";
import { ProvisioningTools } from "./provisioning.tools";

const manifest = {
  id: "com.kubek.paper",
  variables: [
    { key: "GAME_VERSION", options: { from: "versions" } },
    { key: "XMX" },
  ],
  ports: [{ key: "game", default: 25565 }],
};

let users: UsersRepository;
let servers: ServersRepository;
let created: number;
let updated: number;
let tools: ProvisioningTools;

const run = (name: string, user: IUser, args: unknown) =>
  tools
    .tools()
    .find((t) => t.name === name)!
    .run({ user, origin: {} }, args);

const create = (user: IUser, variables: Record<string, number> = {}) =>
  run("create_server", user, {
    name: "lobby",
    typeId: manifest.id,
    variables,
  });

beforeEach(() => {
  const sqlite = sqliteProvider();
  users = new UsersRepository(sqlite);
  servers = new ServersRepository(sqlite);
  users.create(testUser("alice"));
  created = 0;
  updated = 0;
  const task: ITask = {
    id: "t1",
    type: TaskType.SERVER_CREATE,
    status: TaskStatus.SUCCESS,
    progress: 100,
    meta: { serverId: "hidden" },
    createdAt: 0,
    updatedAt: 0,
  };
  tools = new ProvisioningTools(
    fake<ServersService>({
      create: () => {
        created++;
        const server = servers.create({
          name: "lobby",
          status: ServerStatus.STOPPED,
          restartOnError: { enabled: true, attempts: 3 },
          folderId: null,
          blueprintId: manifest.id,
          blueprintVersion: "1.0.0",
          runtimeKind: "native",
          variables: {},
          createdBy: "alice",
        });
        return { server, taskId: "t1" };
      },
      findById: () => ({ blueprintId: manifest.id, variables: {} }) as any,
      updateServerSettings: async () => {
        updated++;
        return {} as any;
      },
    }),
    fake<ServerTypesRegistry>({ get: () => ({ manifest }) as any }),
    fake<VersionResolverService>({}),
    fake<DockerService>({}),
    fake<JavaService>({ assertJavaPathAllowed: async () => {} }),
    fake<TasksService>({ waitFor: async () => task, getTask: () => task }),
    users,
  );
});

describe("create_server", () => {
  test("a restricted user gets access to the new server", async () => {
    const user = testUser("alice", {
      serversRestrict: { enabled: true, allowed: [] },
    });
    users.update(user);
    const result = await create(user);
    expect(result.isError).toBeFalsy();
    const id = users.findById("alice")!.serversRestrict.allowed[0];
    expect(result.content).toContain(id);
    expect(user.serversRestrict.allowed).toEqual([id]);
  });

  test("a key limited to some servers is refused", async () => {
    const user = testUser("alice", {
      apiKey: { id: "k1", name: "claude", mcp: true },
      serversRestrict: { enabled: true, allowed: [] },
    });
    expect((await create(user)).isError).toBe(true);
    expect(created).toBe(0);
  });

  test("a mistyped variable is an error", async () => {
    await expect(create(testUser("alice"), { XXM: 4096 })).rejects.toThrow(
      "XXM",
    );
    expect(created).toBe(0);
  });
});

describe("update_server_settings", () => {
  test("the version can't be changed here", async () => {
    const result = await run("update_server_settings", testUser("alice"), {
      serverId: "s1",
      variables: { GAME_VERSION: "1.21.4" },
    });
    expect(result.isError).toBe(true);
    expect(updated).toBe(0);
  });
});

describe("get_task", () => {
  test("tasks of foreign servers stay hidden", async () => {
    const user = testUser("alice", {
      serversRestrict: { enabled: true, allowed: [] },
    });
    expect((await run("get_task", user, { taskId: "t1" })).isError).toBe(true);
  });
});
