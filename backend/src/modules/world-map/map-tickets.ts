import { randomBytes } from "crypto";

// Sliding, an open map keeps its ticket alive
const TTL_MS = 60 * 60 * 1000;
const MAX_TICKETS = 500;

export interface MapTicket {
  userId: string;
  serverId: string;
}

/**
 * An iframe can't send the Authorization header, so the map is read by a
 * random id in the path. It gives no access to anything else
 */
export class MapTickets {
  private readonly tickets = new Map<string, MapTicket & { until: number }>();

  issue(ticket: MapTicket, now = Date.now()): string {
    for (const [id, entry] of this.tickets) {
      // The map keeps insertion order, the oldest goes first when full
      if (entry.until <= now || this.tickets.size >= MAX_TICKETS) {
        this.tickets.delete(id);
      }
    }
    const id = randomBytes(24).toString("base64url");
    this.tickets.set(id, { ...ticket, until: now + TTL_MS });
    return id;
  }

  resolve(id: string, now = Date.now()): MapTicket | null {
    const entry = this.tickets.get(id);
    if (!entry || entry.until <= now) return null;
    entry.until = now + TTL_MS;
    return { userId: entry.userId, serverId: entry.serverId };
  }
}
