import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { AppEventsService } from "@/core/events/app-events.service";
import type { AccountsService } from "@/modules/accounts/accounts.service";
import type { FtpPasswordService } from "@/modules/accounts/ftp-password.service";
import type { SshKeyService } from "@/modules/accounts/ssh-key.service";
import type { ConfigService } from "@/modules/config/config.service";
import type { RateLimitService } from "@/modules/rate-limit/rate-limit.service";
import type { ServersService } from "@/modules/servers/servers.service";
import { fake } from "@/testing/fake";
import { userWith } from "@/testing/user";
import { AccessArea, type AccessLevel } from "@shared/access/areas";
import fs from "fs";
import net from "net";
import os from "os";
import path from "path";
import ssh2, { Client, type ConnectConfig, type SFTPWrapper } from "ssh2";
import { SftpService } from "./sftp.service";

let cwd: string;
let root: string;
let service: SftpService;
let client: Client | null = null;
let level: AccessLevel;
let publicKey: string | null;

beforeEach(() => {
  cwd = process.cwd();
  root = fs.mkdtempSync(path.join(os.tmpdir(), "kubek-sftp-"));
  process.chdir(root);
  fs.mkdirSync(path.join(root, "servers", "s1"), { recursive: true });
  fs.writeFileSync(path.join(root, "servers", "s1", "eula.txt"), "eula=true\n");
  fs.writeFileSync(path.join(root, "secret.txt"), "panel only");
  fs.symlinkSync(root, path.join(root, "servers", "s1", "escape"));
  level = "manage";
  publicKey = null;
});

afterEach(() => {
  client?.end();
  client = null;
  service.onModuleDestroy();
  process.chdir(cwd);
  fs.rmSync(root, { recursive: true, force: true });
});

const freePort = () =>
  new Promise<number>((resolve) => {
    const probe = net.createServer().listen(0, () => {
      const { port } = probe.address() as net.AddressInfo;
      probe.close(() => resolve(port));
    });
  });

async function start(): Promise<number> {
  const port = await freePort();
  const user = () =>
    userWith({ [AccessArea.FILES]: level }, { id: "u1", username: "steve" });
  service = new SftpService(
    fake<AccountsService>({ findByUsername: user, findById: user }),
    fake<FtpPasswordService>({ verify: (_id, password) => password === "pw" }),
    fake<ServersService>({ findAll: () => [{ id: "s1" } as never] }),
    fake<ConfigService>({
      get: ((key: string) =>
        key === "sftpd" ? { enabled: true, port } : undefined) as never,
    }),
    fake<RateLimitService>({
      hit: () => undefined,
      check: () => undefined,
      fail: () => undefined,
      succeed: () => undefined,
    }),
    fake<AppEventsService>({ on: () => () => {} }),
    fake<SshKeyService>({
      find: () => (publicKey ? { publicKey, setAt: 1 } : null),
    }),
  );
  await service.onModuleInit();
  return port;
}

function connect(
  port: number,
  login: string | ConnectConfig = "pw",
): Promise<SFTPWrapper> {
  const auth = typeof login === "string" ? { password: login } : login;
  client = new Client();
  return new Promise((resolve, reject) => {
    client!
      .on("ready", () =>
        client!.sftp((error, sftp) => (error ? reject(error) : resolve(sftp))),
      )
      .on("error", reject)
      .connect({ host: "127.0.0.1", port, username: "steve", ...auth });
  });
}

const call = <T = void>(
  run: (done: (error: Error | null | undefined, value?: T) => void) => void,
) =>
  new Promise<T>((resolve, reject) =>
    run((error, value) => (error ? reject(error) : resolve(value as T))),
  );

describe("SFTP server", () => {
  test("rejects a wrong password", async () => {
    const port = await start();
    await expect(connect(port, "nope")).rejects.toThrow();
  });

  test("an account with a key takes only that key", async () => {
    const own = ssh2.utils.generateKeyPairSync("ed25519");
    const other = ssh2.utils.generateKeyPairSync("ed25519");
    publicKey = own.public;
    const port = await start();

    await expect(connect(port, "pw")).rejects.toThrow();
    client?.end();
    await expect(
      connect(port, { privateKey: other.private }),
    ).rejects.toThrow();
    client?.end();
    const sftp = await connect(port, { privateKey: own.private });
    const list = await call<{ filename: string }[]>((done) =>
      sftp.readdir("/", done),
    );
    expect(list.map((entry) => entry.filename)).toEqual(["s1"]);
  });

  test("uploads, lists, renames, downloads and removes a file", async () => {
    const sftp = await connect(await start());
    // Big enough to take many pipelined packets
    const data = Buffer.alloc(3 * 1024 * 1024, "kubek");
    const local = path.join(root, "upload.bin");
    fs.writeFileSync(local, data);

    await call((done) => sftp.mkdir("/s1/world", done));
    await call((done) => sftp.fastPut(local, "/s1/world/a.bin", done));
    await call((done) =>
      sftp.rename("/s1/world/a.bin", "/s1/world/b.bin", done),
    );
    const list = await call<{ filename: string }[]>((done) =>
      sftp.readdir("/s1/world", done),
    );
    const copy = path.join(root, "download.bin");
    await call((done) => sftp.fastGet("/s1/world/b.bin", copy, done));

    expect(list.map((entry) => entry.filename)).toEqual(["b.bin"]);
    expect(fs.readFileSync(copy).equals(data)).toBe(true);
    await call((done) => sftp.unlink("/s1/world/b.bin", done));
    await call((done) => sftp.rmdir("/s1/world", done));
    expect(fs.existsSync(path.join(root, "servers", "s1", "world"))).toBe(
      false,
    );
  });

  test("shows server folders at the root and hides escaping links", async () => {
    const sftp = await connect(await start());
    const names = async (dir: string) =>
      (
        await call<{ filename: string }[]>((done) => sftp.readdir(dir, done))
      ).map((entry) => entry.filename);

    expect(await names("/")).toEqual(["s1"]);
    expect(await names("/s1")).toEqual(["eula.txt"]);
  });

  test("never leaves the server folder", async () => {
    const sftp = await connect(await start());
    const read = (file: string) =>
      call<Buffer>((done) => sftp.readFile(file, done));

    await expect(read("/s1/../../secret.txt")).rejects.toThrow();
    await expect(read("/s1/escape/secret.txt")).rejects.toThrow();
    await expect(
      call((done) => sftp.writeFile("/s1/escape/new.txt", "x", done)),
    ).rejects.toThrow();
    await expect(call((done) => sftp.rmdir("/s1", done))).rejects.toThrow();
    expect(fs.existsSync(path.join(root, "new.txt"))).toBe(false);
  });

  test("read access can't change anything", async () => {
    level = "read";
    const sftp = await connect(await start());

    expect(
      String(await call<Buffer>((done) => sftp.readFile("/s1/eula.txt", done))),
    ).toBe("eula=true\n");
    await expect(
      call((done) => sftp.writeFile("/s1/eula.txt", "x", done)),
    ).rejects.toThrow("Permission denied");
    await expect(
      call((done) => sftp.unlink("/s1/eula.txt", done)),
    ).rejects.toThrow("Permission denied");
  });

  test("keeps the host key between restarts", async () => {
    await connect(await start());
    const key = fs.readFileSync(path.join(root, "sftp_host_key"), "utf8");
    service.onModuleDestroy();
    await start();

    expect(fs.readFileSync(path.join(root, "sftp_host_key"), "utf8")).toBe(key);
  });
});
