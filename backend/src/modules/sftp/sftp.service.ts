import { AppEventsService } from "@/core/events/app-events.service";
import type { FTPService } from "@/core/types/config";
import { getErrorMessage } from "@/core/utils/error";
import { AccountsService } from "@/modules/accounts/accounts.service";
import { FtpPasswordService } from "@/modules/accounts/ftp-password.service";
import { SshKeyService } from "@/modules/accounts/ssh-key.service";
import { ConfigService } from "@/modules/config/config.service";
import {
  authenticateFileLogin,
  authorizeKeyLogin,
  subnetAllowed,
} from "@/modules/ftp/file-login";
import { FtpFs } from "@/modules/ftp/ftp-fs";
import { RateLimitService } from "@/modules/rate-limit/rate-limit.service";
import { ServersService } from "@/modules/servers/servers.service";
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { promises as fs } from "fs";
import { join } from "path";
import ssh2, {
  type AuthContext,
  type AuthenticationType,
  type Connection,
  type PublicKeyAuthContext,
} from "ssh2";
import { SftpSession } from "./sftp-session";

export const DEFAULT_SFTP_PORT = 2022;
const HOST_KEY_FILE = "sftp_host_key";
const MAX_CONNECTIONS = 50;
const MAX_AUTH_ATTEMPTS = 3;
// An SSH agent offers every key it holds
const MAX_KEY_ATTEMPTS = 10;
const LOGIN_TIMEOUT_MS = 30_000;

/** Port, SFTP_PORT wins over the panel setting */
export function resolveSftpPort(
  config: FTPService | undefined,
  env: NodeJS.ProcessEnv = process.env,
): number {
  const fromEnv = Number(env.SFTP_PORT);
  if (env.SFTP_PORT && Number.isInteger(fromEnv) && fromEnv > 0) return fromEnv;
  const fromConfig = Number(config?.port);
  if (Number.isInteger(fromConfig) && fromConfig > 0) return fromConfig;
  return DEFAULT_SFTP_PORT;
}

/** Built-in SFTP server, same accounts, password and folders as FTP */
@Injectable()
export class SftpService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SftpService.name);
  private server: InstanceType<typeof ssh2.Server> | null = null;
  private port: number | null = null;
  private readonly clients = new Set<Connection>();
  // Logged in connections per account
  private readonly sessions = new Map<string, Set<Connection>>();
  // Settings changes are applied one after another
  private applying: Promise<void> = Promise.resolve();

  constructor(
    private readonly accounts: AccountsService,
    private readonly ftpPasswords: FtpPasswordService,
    private readonly serversService: ServersService,
    private readonly configService: ConfigService,
    private readonly rateLimit: RateLimitService,
    private readonly events: AppEventsService,
    private readonly sshKeys: SshKeyService,
  ) {}

  async onModuleInit(): Promise<void> {
    this.events.on("config.changed", ({ after }) => this.apply(after.sftpd));
    this.events.on("account.ftp_password_changed", ({ userId }) =>
      this.dropSessions(userId),
    );
    await this.apply(this.configService.get("sftpd"));
  }

  onModuleDestroy(): void {
    this.stop();
  }

  /** Port the server listens on, null while it's off */
  get listeningPort(): number | null {
    return this.port;
  }

  apply(config: FTPService | undefined): Promise<void> {
    this.applying = this.applying
      .then(async () => {
        const port = resolveSftpPort(config);
        if (!config?.enabled) {
          this.stop();
          return;
        }
        if (this.server && this.port === port) return;
        this.stop();
        await this.start(port);
      })
      .catch((error: unknown) => {
        this.logger.error(`SFTP server: ${getErrorMessage(error)}`);
      });
    return this.applying;
  }

  private async start(port: number): Promise<void> {
    const server = new ssh2.Server(
      { hostKeys: [await this.hostKey()] },
      (client, info) => this.onConnection(client, info.ip),
    );
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, () => {
        server.off("error", reject);
        resolve();
      });
    });
    server.on("error", (error: Error) => {
      this.logger.error(`SFTP server: ${error.message}`);
    });
    this.server = server;
    this.port = port;
    this.logger.log(`SFTP listening on port ${port}`);
  }

  private stop(): void {
    if (!this.server) return;
    for (const client of this.clients) client.end();
    this.clients.clear();
    this.sessions.clear();
    this.server.close();
    this.server = null;
    this.port = null;
    this.logger.log("SFTP stopped");
  }

  // Generated once, clients remember it and warn when it changes
  private async hostKey(): Promise<string> {
    const path = join(process.cwd(), HOST_KEY_FILE);
    try {
      return await fs.readFile(path, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    const { private: key } = ssh2.utils.generateKeyPairSync("ed25519");
    await fs.writeFile(path, key, { mode: 0o600, flag: "wx" });
    return key;
  }

  private onConnection(client: Connection, ip: string): void {
    const address = ip.replace(/^::ffff:/i, "");
    client.on("error", (error) =>
      this.logger.debug(`SFTP client ${address}: ${error.message}`),
    );
    if (
      this.clients.size >= MAX_CONNECTIONS ||
      !subnetAllowed(this.configService, address)
    ) {
      client.end();
      return;
    }
    this.clients.add(client);

    let userId: string | null = null;
    let attempts = 0;
    let keyAttempts = 0;
    // Idle unauthenticated connections would use up the limit
    const timer = setTimeout(() => client.end(), LOGIN_TIMEOUT_MS);
    client.on("close", () => {
      clearTimeout(timer);
      this.clients.delete(client);
      if (userId) this.sessions.get(userId)?.delete(client);
    });

    client.on("authentication", (ctx: AuthContext) => {
      const methods: AuthenticationType[] = ["publickey", "password"];
      if (ctx.method === "publickey") {
        const id = this.checkKey(ctx, address);
        if (!id) {
          ctx.reject(methods);
          if (++keyAttempts >= MAX_KEY_ATTEMPTS) client.end();
          return;
        }
        // Without a signature the client only asks if the key would do
        if (ctx.signature) userId = id;
        return ctx.accept();
      }
      if (ctx.method !== "password") return ctx.reject(methods);
      try {
        userId = this.authenticate(ctx.username, ctx.password, address);
      } catch (error) {
        this.logger.warn(`SFTP login failed: ${getErrorMessage(error)}`);
        userId = null;
      }
      if (userId) return ctx.accept();
      ctx.reject(methods);
      if (++attempts >= MAX_AUTH_ATTEMPTS) client.end();
    });

    client.on("ready", () => {
      clearTimeout(timer);
      const id = userId!;
      this.track(id, client);
      client.on("session", (acceptSession) => {
        acceptSession().on("sftp", (acceptSftp) =>
          this.serve(id, acceptSftp()),
        );
      });
    });
  }

  private serve(
    userId: string,
    sftp: ConstructorParameters<typeof SftpSession>[0],
  ): void {
    const jail = new FtpFs({
      getUser: () => this.accounts.findById(userId),
      listServerIds: () =>
        this.serversService.findAll().map((server) => server.id),
    });
    const session = new SftpSession(sftp, jail);
    sftp.on("close", () => void session.dispose());
    sftp.on("end", () => sftp.end());
  }

  private authenticate(
    username: string,
    password: string,
    ip: string,
  ): string | null {
    // An account with a key has turned the password off
    const user = this.accounts.findByUsername(username);
    if (user && this.sshKeys.find(user.id)) return null;
    return authenticateFileLogin(
      {
        accounts: this.accounts,
        ftpPasswords: this.ftpPasswords,
        config: this.configService,
        rateLimit: this.rateLimit,
        logger: this.logger,
      },
      username,
      password,
      ip,
    );
  }

  /** Id of the account the offered key belongs to */
  private checkKey(ctx: PublicKeyAuthContext, ip: string): string | null {
    const user = this.accounts.findByUsername(ctx.username);
    const stored = user && this.sshKeys.find(user.id);
    if (!stored) return null;
    const key = ssh2.utils.parseKey(stored.publicKey);
    if (key instanceof Error) return null;
    if (ctx.key.algo !== key.type) return null;
    if (!ctx.key.data.equals(key.getPublicSSH())) return null;
    if (
      ctx.signature &&
      key.verify(ctx.blob!, ctx.signature, ctx.hashAlgo) !== true
    ) {
      return null;
    }
    const deps = { accounts: this.accounts, config: this.configService };
    return authorizeKeyLogin(deps, ctx.username, ip);
  }

  private track(userId: string, client: Connection): void {
    let set = this.sessions.get(userId);
    if (!set) {
      set = new Set();
      this.sessions.set(userId, set);
    }
    set.add(client);
  }

  /** New or removed password kicks the old sessions */
  private dropSessions(userId: string): void {
    for (const client of this.sessions.get(userId) ?? []) client.end();
    this.sessions.delete(userId);
  }
}
