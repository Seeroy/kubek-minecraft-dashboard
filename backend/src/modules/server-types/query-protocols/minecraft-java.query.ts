import { getFullInfo } from "@hloth/minecraft-query";
import { Injectable } from "@nestjs/common";
import { GamedigQuery } from "./gamedig.query";
import type { QueryProtocol, QueryResult } from "./query-protocol.interface";

// Loopback answers in milliseconds, a longer wait only delays the ping fallback
const GS4_TIMEOUT_MS = 1500;

/**
 * Minecraft Java query: GS4 first for the full player list, then the TCP status ping.
 * GS4 is off by default on Velocity and on servers with enable-query=false,
 * but every server answers the status ping on its game port
 */
@Injectable()
export class MinecraftJavaQuery implements QueryProtocol {
  constructor(private readonly gamedig: GamedigQuery) {}

  async query({
    host,
    port,
  }: {
    host: string;
    port: number;
  }): Promise<QueryResult | null> {
    const full = await getFullInfo({
      hostname: host,
      port,
      timeoutMs: GS4_TIMEOUT_MS,
      // The library drops the result of its own retries
      retries: 0,
    }).catch(() => null);

    if (full) {
      return {
        players: {
          max: full.maxPlayers,
          online: full.onlinePlayers,
          list: full.players,
        },
        version: full.version,
      };
    }

    const ping = await this.gamedig
      .forType("protocol-minecraftvanilla")!
      .query({ host, port });
    if (!ping) return null;
    // Ping version reads like "Paper 1.21.4", runtime.gameVersion wants the bare one
    return { players: ping.players };
  }
}
