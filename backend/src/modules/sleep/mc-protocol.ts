import net from "net";

// Handshake, status and login packets are tiny, more is not a client
const MAX_PACKET = 8 * 1024;
// A status answer carries the icon
const MAX_STATUS = 256 * 1024;

export const NextState = { STATUS: 1, LOGIN: 2, TRANSFER: 3 } as const;

export interface StatusResponse {
  version?: { name?: string; protocol?: number };
  players?: { max?: number; online?: number };
  description?: unknown;
  favicon?: string;
}

export interface Packet {
  id: number;
  body: Buffer;
}

export function varInt(value: number): Buffer {
  const bytes: number[] = [];
  let rest = value >>> 0;
  do {
    const byte = rest & 0x7f;
    rest >>>= 7;
    bytes.push(rest ? byte | 0x80 : byte);
  } while (rest);
  return Buffer.from(bytes);
}

/** Value and its size, null while the bytes are not all here */
export function readVarInt(
  buffer: Buffer,
  offset = 0,
): { value: number; size: number } | null {
  let value = 0;
  for (let size = 0; size < 5; size++) {
    const byte = buffer[offset + size];
    if (byte === undefined) return null;
    value |= (byte & 0x7f) << (7 * size);
    if (!(byte & 0x80)) return { value: value | 0, size: size + 1 };
  }
  throw new Error("VarInt is too long");
}

export function mcString(text: string): Buffer {
  const bytes = Buffer.from(text, "utf8");
  return Buffer.concat([varInt(bytes.length), bytes]);
}

export function readString(buffer: Buffer, offset = 0) {
  const length = readVarInt(buffer, offset);
  const end = length ? offset + length.size + length.value : Infinity;
  if (!length || length.value < 0 || end > buffer.length) {
    throw new Error("Truncated string");
  }
  return { value: buffer.toString("utf8", offset + length.size, end), end };
}

export function packet(id: number, ...parts: Buffer[]): Buffer {
  const body = Buffer.concat([varInt(id), ...parts]);
  return Buffer.concat([varInt(body.length), body]);
}

/** Cuts a byte stream into packets, throws on an oversized one */
export class PacketReader {
  private buffer = Buffer.alloc(0);

  constructor(private readonly maxLength = MAX_PACKET) {}

  push(chunk: Buffer): Packet[] {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    const packets: Packet[] = [];
    for (;;) {
      const length = readVarInt(this.buffer);
      if (!length) return packets;
      if (length.value <= 0 || length.value > this.maxLength) {
        throw new Error("Bad packet length");
      }
      const end = length.size + length.value;
      if (this.buffer.length < end) return packets;
      const data = this.buffer.subarray(length.size, end);
      const id = readVarInt(data);
      if (!id) throw new Error("Packet without id");
      packets.push({ id: id.value, body: data.subarray(id.size) });
      this.buffer = this.buffer.subarray(end);
    }
  }
}

export function handshake(host: string, port: number, next: number): Buffer {
  const portBytes = Buffer.alloc(2);
  portBytes.writeUInt16BE(port);
  // -1 asks the server to answer with its own protocol version
  return packet(0, varInt(-1), mcString(host), portBytes, varInt(next));
}

export function parseHandshake(body: Buffer) {
  const protocol = readVarInt(body);
  if (!protocol) throw new Error("Bad handshake");
  const host = readString(body, protocol.size);
  const next = readVarInt(body, host.end + 2);
  if (!next) throw new Error("Bad handshake");
  return { protocol: protocol.value, next: next.value };
}

/** Server list ping, null when nothing answers */
export function fetchStatus(
  host: string,
  port: number,
  timeoutMs = 3000,
): Promise<StatusResponse | null> {
  return new Promise((resolve) => {
    const reader = new PacketReader(MAX_STATUS);
    const socket = net.connect({ host, port });
    const finish = (value: StatusResponse | null) => {
      socket.destroy();
      resolve(value);
    };
    socket.setTimeout(timeoutMs, () => finish(null));
    socket.on("error", () => finish(null));
    socket.on("close", () => resolve(null));
    socket.on("connect", () => {
      socket.write(handshake(host, port, NextState.STATUS));
      socket.write(packet(0));
    });
    socket.on("data", (chunk: Buffer) => {
      try {
        const [response] = reader.push(chunk);
        if (!response) return;
        finish(JSON.parse(readString(response.body).value) as StatusResponse);
      } catch {
        finish(null);
      }
    });
  });
}
