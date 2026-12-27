import type { FtpFs } from "@/modules/ftp/ftp-fs";
import type { Stats } from "fs";
import { promises as fs } from "fs";
import { posix } from "path";
import ssh2, { type Attributes, type FileEntry, type SFTPWrapper } from "ssh2";

const { OPEN_MODE, STATUS_CODE } = ssh2.utils.sftp;

// Clients pipeline reads, one answer stays under the usual packet size
const MAX_READ = 256 * 1024;
const MAX_HANDLES = 128;
const DIR_BATCH = 100;

type Handle =
  | { kind: "file"; file: fs.FileHandle; path: string; write: boolean }
  | { kind: "dir"; entries: string[]; path: string };

function toAttributes(stats: Stats): Attributes {
  return {
    mode: stats.mode,
    size: stats.size,
    uid: 0,
    gid: 0,
    atime: Math.floor(stats.atime.getTime() / 1000),
    mtime: Math.floor(stats.mtime.getTime() / 1000),
  };
}

// The ls -l line some clients show as is
function longName(name: string, stats: Stats): string {
  const type = stats.isDirectory() ? "d" : "-";
  const date = stats.mtime.toDateString().slice(4);
  return `${type}rw-r--r-- 1 kubek kubek ${stats.size} ${date} ${name}`;
}

function statusOf(error: unknown): number {
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  if (code === "ENOENT") return STATUS_CODE.NO_SUCH_FILE;
  if (code === "EACCES" || code === "EPERM") {
    return STATUS_CODE.PERMISSION_DENIED;
  }
  return STATUS_CODE.FAILURE;
}

/** SFTP requests of one session, every path goes through the FTP jail */
export class SftpSession {
  private readonly handles = new Map<number, Handle>();
  private nextHandle = 0;

  constructor(
    private readonly sftp: SFTPWrapper,
    private readonly jail: FtpFs,
  ) {
    this.bind();
  }

  /** Close what the client left open */
  async dispose(): Promise<void> {
    const open = [...this.handles.values()];
    this.handles.clear();
    await Promise.all(
      open.map(async (h) => {
        if (h.kind === "file") await h.file.close();
      }),
    );
  }

  private bind(): void {
    const sftp = this.sftp;

    sftp.on("REALPATH", (id, path) => {
      const full = clean(path);
      sftp.name(id, [{ filename: full, longname: full, attrs: {} as never }]);
    });
    const stat = (id: number, path: string) =>
      this.answer(id, async () => {
        sftp.attrs(id, toAttributes(await this.stat(clean(path))));
      });
    sftp.on("STAT", stat);
    // Links that leave the server folder are hidden, the rest follow
    sftp.on("LSTAT", stat);
    sftp.on("FSTAT", (id, handle) =>
      this.answer(id, async () => {
        const open = this.file(handle);
        sftp.attrs(id, toAttributes(await open.file.stat()));
      }),
    );

    sftp.on("OPENDIR", (id, path) =>
      this.answer(id, async () => {
        const dir = clean(path);
        const entries = await this.list(dir);
        sftp.handle(id, this.keep({ kind: "dir", entries, path: dir }));
      }),
    );
    sftp.on("READDIR", (id, handle) =>
      this.answer(id, async () => {
        const dir = this.lookup(handle);
        if (dir?.kind !== "dir") throw new Error("not a directory handle");
        if (dir.entries.length === 0) {
          sftp.status(id, STATUS_CODE.EOF);
          return;
        }
        const batch = dir.entries.splice(0, DIR_BATCH);
        sftp.name(id, await this.describe(dir.path, batch));
      }),
    );

    sftp.on("OPEN", (id, path, flags, attrs) =>
      this.answer(id, () => this.open(id, clean(path), flags, attrs)),
    );
    sftp.on("READ", (id, handle, offset, length) =>
      this.answer(id, async () => {
        const open = this.file(handle);
        const buffer = Buffer.alloc(Math.min(length, MAX_READ));
        const { bytesRead } = await open.file.read(
          buffer,
          0,
          buffer.length,
          offset,
        );
        if (bytesRead === 0) sftp.status(id, STATUS_CODE.EOF);
        else sftp.data(id, buffer.subarray(0, bytesRead));
      }),
    );
    sftp.on("WRITE", (id, handle, offset, data) =>
      this.answer(id, async () => {
        const open = this.file(handle);
        // Rights may be revoked while the file is open
        this.jail.resolve(open.path, true, "write");
        let written = 0;
        while (written < data.length) {
          const result = await open.file.write(
            data,
            written,
            data.length - written,
            offset + written,
          );
          written += result.bytesWritten;
        }
        sftp.status(id, STATUS_CODE.OK);
      }),
    );
    sftp.on("CLOSE", (id, handle) =>
      this.answer(id, async () => {
        const open = this.lookup(handle);
        if (!open) throw new Error("unknown handle");
        this.handles.delete(handle.readUInt32BE(0));
        if (open.kind === "file") await open.file.close();
        sftp.status(id, STATUS_CODE.OK);
      }),
    );

    sftp.on("REMOVE", (id, path) =>
      this.done(id, () =>
        fs.unlink(this.jail.resolveEntry(clean(path), true, "manage")),
      ),
    );
    sftp.on("RMDIR", (id, path) =>
      this.done(id, () =>
        fs.rmdir(this.jail.resolveEntry(clean(path), true, "manage")),
      ),
    );
    sftp.on("MKDIR", (id, path) =>
      this.done(id, () =>
        fs.mkdir(this.jail.resolveEntry(clean(path), false, "write")),
      ),
    );
    sftp.on("RENAME", (id, from, to) =>
      this.done(id, () =>
        fs.rename(
          this.jail.resolveEntry(clean(from), true, "write"),
          this.jail.resolveEntry(clean(to), false, "write"),
        ),
      ),
    );
    sftp.on("SETSTAT", (id, path, attrs) =>
      this.done(id, () =>
        applyAttributes(
          this.jail.resolveEntry(clean(path), true, "write"),
          attrs,
        ),
      ),
    );
    sftp.on("FSETSTAT", (id, handle, attrs) =>
      this.done(id, async () => {
        const open = this.file(handle);
        await applyAttributes(
          this.jail.resolve(open.path, true, "write"),
          attrs,
        );
      }),
    );
    // Links could point outside the server folder
    for (const event of ["READLINK", "SYMLINK"] as const) {
      sftp.on(event, (id: number) =>
        sftp.status(id, STATUS_CODE.OP_UNSUPPORTED),
      );
    }
  }

  private answer(id: number, work: () => Promise<void> | void): void {
    void (async () => work())().catch((error: unknown) => {
      this.sftp.status(id, statusOf(error));
    });
  }

  private done(id: number, work: () => Promise<unknown>): void {
    this.answer(id, async () => {
      await work();
      this.sftp.status(id, STATUS_CODE.OK);
    });
  }

  private async open(
    id: number,
    path: string,
    flags: number,
    attrs: Attributes,
  ): Promise<void> {
    if (this.handles.size >= MAX_HANDLES) throw new Error("too many handles");
    const writeFlags =
      OPEN_MODE.WRITE | OPEN_MODE.APPEND | OPEN_MODE.CREAT | OPEN_MODE.TRUNC;
    const write = (flags & writeFlags) !== 0;
    const full = write
      ? this.jail.resolveEntry(path, false, "write")
      : this.jail.resolve(path);
    const mode = ssh2.utils.sftp.flagsToString(flags);
    if (!mode) throw new Error("unsupported open flags");
    const file = await fs.open(
      full,
      mode,
      attrs.mode ? attrs.mode & 0o755 : undefined,
    );
    this.sftp.handle(id, this.keep({ kind: "file", file, path, write }));
  }

  private keep(handle: Handle): Buffer {
    const key = ++this.nextHandle;
    this.handles.set(key, handle);
    const buffer = Buffer.alloc(4);
    buffer.writeUInt32BE(key);
    return buffer;
  }

  private lookup(handle: Buffer): Handle | undefined {
    return handle.length === 4
      ? this.handles.get(handle.readUInt32BE(0))
      : undefined;
  }

  private file(handle: Buffer): Extract<Handle, { kind: "file" }> {
    const open = this.lookup(handle);
    if (open?.kind !== "file") throw new Error("not a file handle");
    return open;
  }

  private stat(path: string): Promise<Stats> {
    return new Promise((resolve, reject) =>
      this.jail.stat(path, (err, stats) =>
        err ? reject(err) : resolve(stats!),
      ),
    );
  }

  private list(path: string): Promise<string[]> {
    return new Promise((resolve, reject) =>
      this.jail.readdir(path, (err, names) =>
        err ? reject(err) : resolve(names!),
      ),
    );
  }

  private async describe(dir: string, names: string[]): Promise<FileEntry[]> {
    const entries = await Promise.all(
      names.map(async (name) => {
        const stats = await this.stat(posix.join(dir, name)).catch(() => null);
        // Removed between the listing and now
        return stats
          ? {
              filename: name,
              longname: longName(name, stats),
              attrs: toAttributes(stats),
            }
          : null;
      }),
    );
    return entries.filter((entry) => entry !== null);
  }
}

/** Virtual absolute path, ".." can't climb above the root */
function clean(path: string): string {
  return posix.resolve("/", path);
}

// Modes are left alone, clients like to send theirs after an upload
async function applyAttributes(
  full: string,
  attrs: Partial<Attributes>,
): Promise<void> {
  if (attrs.size !== undefined) await fs.truncate(full, attrs.size);
  if (attrs.atime !== undefined && attrs.mtime !== undefined) {
    await fs.utimes(full, attrs.atime, attrs.mtime);
  }
}
