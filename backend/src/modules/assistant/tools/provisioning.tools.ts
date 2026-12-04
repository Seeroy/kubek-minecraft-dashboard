import { UsersRepository } from "@/modules/database/repositories/users.repository";
import { JavaService } from "@/modules/java/java.service";
import { DockerService } from "@/modules/server-types/runtime/docker.service";
import { ServerTypesRegistry } from "@/modules/server-types/server-types-registry.service";
import { VersionResolverService } from "@/modules/server-types/versions/version-resolver.service";
import { ServersService } from "@/modules/servers/servers.service";
import { TasksService } from "@/modules/tasks/tasks.service";
import { seesAllServers } from "@/core/utils/serverAccess";
import type { KubekBlueprintManifest } from "@kubekpanel/blueprint-sdk";
import { Injectable } from "@nestjs/common";
import { AccessArea } from "@shared/access/areas";
import { canSeeServer } from "@shared/access/can";
import { AuditAction, AuditCategory } from "@shared/types/audit.types";
import type { IUser } from "@shared/types/user.types";
import { z } from "zod";
import { containsRedaction } from "./file-edits";
import { awaitTask } from "./task-wait";
import { failure, json, serverArgs, text } from "./tool-args";
import {
  type AssistantTool,
  type ToolContext,
  type ToolGroup,
  defineTool,
} from "./tool.types";

const CUSTOM_BLUEPRINT_ID = "com.kubek.custom";
const VERSIONS_LIMIT = 100;
// MCP clients drop long calls, the model follows up with get_task
const MCP_WAIT_MS = 45_000;

const variables = z
  .record(z.string().max(64), z.union([z.string(), z.number(), z.boolean()]))
  .describe("Variable and port values by key, see list_server_types");

const typeId = z
  .string()
  .min(1)
  .describe("Server type id as returned by list_server_types");

const createArgs = z.object({
  name: z.string().min(1).max(100),
  typeId,
  variables: variables.default({}),
  runtime: z.enum(["native", "docker"]).optional(),
});

const updateArgs = serverArgs({
  name: z.string().min(1).max(100).optional(),
  variables: variables.optional(),
  restartOnError: z
    .object({ enabled: z.boolean(), attempts: z.number().int().min(0).max(100) })
    .optional(),
}).refine(
  (a) =>
    a.name !== undefined ||
    a.restartOnError !== undefined ||
    Object.keys(a.variables ?? {}).length > 0,
  { message: "Nothing to change" },
);

type CreateArgs = z.infer<typeof createArgs>;
type UpdateArgs = z.infer<typeof updateArgs>;

/** Creating servers and changing how they launch */
@Injectable()
export class ProvisioningTools implements ToolGroup {
  constructor(
    private readonly servers: ServersService,
    private readonly registry: ServerTypesRegistry,
    private readonly versions: VersionResolverService,
    private readonly docker: DockerService,
    private readonly java: JavaService,
    private readonly tasks: TasksService,
    private readonly users: UsersRepository,
  ) {}

  tools(): AssistantTool[] {
    return [
      this.listTypes(),
      this.listVersions(),
      this.createServer(),
      this.getTask(),
      this.updateSettings(),
    ];
  }

  private listTypes() {
    return defineTool({
      name: "list_server_types",
      description:
        "Server types that can be created. Pass typeId to get its variables and ports",
      kind: "read",
      access: [AccessArea.SERVERS, "write"],
      serverScoped: false,
      args: z.object({ typeId: typeId.optional() }),
      run: (_ctx, args) => {
        const types = this.creatable();
        if (!args.typeId) {
          return Promise.resolve(
            json(
              types.map((m) => ({ id: m.id, name: m.name, game: m.game })),
            ),
          );
        }
        const manifest = types.find((m) => m.id === args.typeId);
        if (!manifest) return Promise.resolve(failure("Unknown server type"));
        return Promise.resolve(
          json({
            id: manifest.id,
            name: manifest.name,
            description: manifest.description,
            runtime: manifest.runtime.kind,
            variables: manifest.variables.map((v) => ({
              key: v.key,
              label: v.label,
              type: v.type,
              default: v.default,
              rules: v.rules,
              options: v.options,
            })),
            ports: manifest.ports.map((p) => ({
              key: p.key,
              default: p.default,
            })),
          }),
        );
      },
    });
  }

  private listVersions() {
    return defineTool({
      name: "list_versions",
      description: "Versions a server type offers",
      kind: "read",
      access: [AccessArea.SERVERS, "write"],
      serverScoped: false,
      args: z.object({
        typeId,
        search: z.string().max(64).optional().describe("Substring to match"),
      }),
      run: async (_ctx, { typeId, search }) => {
        const blueprint = this.registry.get(typeId);
        if (!blueprint?.valid) return failure("Unknown server type");
        const all = await this.versions.listLabeledVersions(blueprint);
        const found = search
          ? all.filter((v) => `${v.id} ${v.label ?? ""}`.includes(search))
          : all;
        return json({
          variable: blueprint.manifest.variables.find(
            (v) => v.options?.from === "versions",
          )?.key,
          total: found.length,
          versions: found
            .slice(0, VERSIONS_LIMIT)
            .map((v) => (v.label ? `${v.id} (${v.label})` : v.id)),
        });
      },
    });
  }

  private createServer() {
    return defineTool<CreateArgs>({
      name: "create_server",
      description:
        "Create a server and install it. Check list_server_types and list_versions first, pick ports other servers don't use. Set a variable that accepts a license only after the user agreed to it",
      kind: "write",
      access: [AccessArea.SERVERS, "write"],
      serverScoped: false,
      args: createArgs,
      preview: (_ctx, args) =>
        Promise.resolve({
          type: "summary",
          title: `New server "${args.name}"`,
          lines: [
            `type: ${args.typeId}`,
            ...Object.entries(args.variables).map(([k, v]) => `${k}: ${v}`),
            ...(args.runtime ? [`runtime: ${args.runtime}`] : []),
          ],
        }),
      run: async (ctx, args) => {
        const { user } = ctx;
        // A key keeps its own server list, a new server would be out of its reach
        if (user.apiKey && !seesAllServers(user)) {
          return failure("A key limited to some servers can't create new ones");
        }
        if (args.typeId === CUSTOM_BLUEPRINT_ID) {
          return failure(
            "Custom cores need a jar upload, create this server in the panel",
          );
        }
        const manifest = this.registry.get(args.typeId)?.manifest;
        if (!manifest) return failure("Unknown server type");
        await this.checkVariables(manifest, args.variables, user);

        const { server, taskId } = this.servers.create(
          {
            name: args.name,
            blueprintId: args.typeId,
            variables: args.variables,
            runtime: args.runtime,
          },
          user.id,
        );
        this.grantCreator(user, server.id);

        const result = await this.wait(ctx, taskId, `Install of "${args.name}"`);
        return {
          ...result,
          content: `${result.content}\nServer id ${server.id}`,
        };
      },
      audit: ({ name }) => ({
        action: AuditAction.SERVER_CREATE,
        category: AuditCategory.SERVER,
        resourceName: name,
      }),
    });
  }

  private getTask() {
    return defineTool({
      name: "get_task",
      description: "Status of a background task, like a server install",
      kind: "read",
      access: "serverView",
      serverScoped: false,
      args: z.object({ taskId: z.string().min(1).max(64) }),
      run: ({ user }, { taskId }) => {
        const task = this.tasks.getTask(taskId);
        const serverId = task?.meta?.serverId;
        if (!task || (serverId && !canSeeServer(user, serverId))) {
          return Promise.resolve(failure("Task not found"));
        }
        return Promise.resolve(
          json({
            type: task.type,
            status: task.status,
            progress: task.progress,
            step: task.step,
            serverId,
            error: task.error?.message,
          }),
        );
      },
    });
  }

  private updateSettings() {
    return defineTool<UpdateArgs>({
      name: "update_server_settings",
      description:
        "Change the name, launch variables like memory, ports or Java, and auto restart of a server. Applies on the next start. Changing the version needs a core change in the panel",
      kind: "write",
      access: [AccessArea.SETTINGS, "write"],
      serverScoped: true,
      args: updateArgs,
      preview: (_ctx, args) => {
        const server = this.servers.findById(args.serverId)!;
        const lines: string[] = [];
        if (args.name !== undefined) {
          lines.push(`name: ${server.name} -> ${args.name}`);
        }
        for (const [key, value] of Object.entries(args.variables ?? {})) {
          lines.push(`${key}: ${server.variables?.[key] ?? "-"} -> ${value}`);
        }
        if (args.restartOnError) {
          const { enabled, attempts } = args.restartOnError;
          lines.push(`auto restart: ${enabled ? `${attempts} attempts` : "off"}`);
        }
        return Promise.resolve({
          type: "summary",
          title: `Settings of ${server.name}`,
          lines,
        });
      },
      run: async ({ user }, args) => {
        const server = this.servers.findById(args.serverId)!;
        if (args.variables) {
          const manifest = this.registry.get(server.blueprintId)?.manifest;
          if (!manifest) return failure("Server type not found");
          const versionKey = manifest.variables.find(
            (v) => v.options?.from === "versions",
          )?.key;
          // A new value alone would not download anything
          if (versionKey && versionKey in args.variables) {
            return failure("The version is changed with a core change in the panel");
          }
          await this.checkVariables(
            manifest,
            args.variables,
            user,
            server.variables?.JAVA_PATH,
          );
        }
        await this.servers.updateServerSettings(args.serverId, {
          name: args.name,
          variables: args.variables,
          restartOnError: args.restartOnError,
        });
        return text("Saved, restart the server to apply");
      },
      audit: () => ({
        action: AuditAction.SERVER_SETTINGS_UPDATE,
        category: AuditCategory.SERVER,
      }),
    });
  }

  private creatable(): KubekBlueprintManifest[] {
    const dockerUp = this.docker.available();
    return this.registry
      .listValid()
      .map((b) => b.manifest)
      .filter(
        (m) =>
          m.id !== CUSTOM_BLUEPRINT_ID &&
          this.registry.isSupportedHere(m) &&
          (m.runtime.kind !== "docker" ||
            (dockerUp && this.docker.profileUsable(m))),
      );
  }

  /** Validation drops unknown keys silently, a typo has to reach the model */
  private async checkVariables(
    manifest: KubekBlueprintManifest,
    values: Record<string, string | number | boolean>,
    user: IUser,
    currentJavaPath?: unknown,
  ): Promise<void> {
    const known = new Set([
      "JAVA_PATH",
      ...manifest.variables.map((v) => v.key),
      ...manifest.ports.map((p) => p.key),
    ]);
    const unknown = Object.keys(values).filter((key) => !known.has(key));
    if (unknown.length) {
      throw new Error(`Unknown variables: ${unknown.join(", ")}`);
    }
    if (Object.values(values).some((v) => containsRedaction(String(v)))) {
      throw new Error("A value contains the [redacted] placeholder");
    }
    await this.java.assertJavaPathAllowed(
      values.JAVA_PATH,
      user,
      currentJavaPath,
    );
  }

  private grantCreator(user: IUser, serverId: string): void {
    if (seesAllServers(user)) return;
    this.users.addServerAccess(user.id, serverId);
    // The running chat keeps this object, later calls need the new server too
    user.serversRestrict.allowed.push(serverId);
  }

  private wait(ctx: ToolContext, taskId: string, label: string) {
    return awaitTask(
      this.tasks,
      taskId,
      label,
      ctx.signal,
      ctx.origin.mcp ? MCP_WAIT_MS : undefined,
    );
  }
}
