import net from "net";
import {
  mcString,
  NextState,
  type Packet,
  PacketReader,
  packet,
  parseHandshake,
  readString,
  type StatusResponse,
} from "./mc-protocol";

const CLIENT_TIMEOUT_MS = 5000;
const MAX_CLIENTS = 64;

export interface WakeListenerOptions {
  /** What the sleeping server looks like in the server list */
  status: () => StatusResponse;
  /** A player tries to join, returns the text of the disconnect screen */
  onLogin: (name: string) => Promise<string>;
}

/**
 * Stands on the port of a sleeping server. Server list pings get the cached
 * answer and wake nothing, scanners send them all day. A join does
 */
export class WakeListener {
  private readonly sockets = new Set<net.Socket>();
  private readonly server = net.createServer((socket) => this.accept(socket));

  constructor(private readonly options: WakeListenerOptions) {
    this.server.maxConnections = MAX_CLIENTS;
  }

  listen(port: number, host?: string): Promise<void> {
    return new Promise((resolve, reject) => {
      this.server.once("error", reject);
      this.server.listen({ port, host }, () => {
        this.server.off("error", reject);
        this.server.on("error", () => {});
        resolve();
      });
    });
  }

  /** Resolves once the port is free again */
  close(): Promise<void> {
    return new Promise((resolve) => {
      this.server.close(() => resolve());
      for (const socket of this.sockets) socket.destroySoon();
    });
  }

  private accept(socket: net.Socket): void {
    this.sockets.add(socket);
    socket.on("close", () => this.sockets.delete(socket));
    socket.on("error", () => socket.destroy());
    socket.setTimeout(CLIENT_TIMEOUT_MS, () => socket.destroy());

    const reader = new PacketReader();
    let state: number | null = null;
    socket.on("data", (chunk: Buffer) => {
      try {
        for (const item of reader.push(chunk)) {
          if (state === null) state = parseHandshake(item.body).next;
          else if (state === NextState.STATUS) this.answerStatus(socket, item);
          else void this.answerLogin(socket, item);
        }
      } catch {
        // legacy pings and junk
        socket.destroy();
      }
    });
  }

  private answerStatus(socket: net.Socket, { id, body }: Packet): void {
    if (id === 0) {
      const json = JSON.stringify(this.options.status());
      socket.write(packet(0, mcString(json)));
    } else if (id === 1) {
      socket.end(packet(1, body));
    }
  }

  private async answerLogin(socket: net.Socket, { id, body }: Packet) {
    if (id !== 0) return;
    const name = readString(body).value;
    const text = await this.options.onLogin(name).catch(() => "");
    if (!socket.destroyed) {
      socket.end(packet(0, mcString(JSON.stringify({ text }))));
    }
  }
}
