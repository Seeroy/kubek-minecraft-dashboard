export interface ServerSleepSettings {
  enabled: boolean;
  /** Minutes with nobody online before the server stops */
  idleMinutes: number;
  /** Only whitelisted names wake the server */
  whitelistOnly: boolean;
  /** Disconnect screen of the player who woke it, {seconds} is the start time */
  message: string;
  /** Second MOTD line while asleep */
  note: string;
}

export type SleepUnsupportedReason = "protocol" | "docker";

export interface ServerSleepView extends ServerSleepSettings {
  sleeping: boolean;
  lastStartSeconds: number | null;
  unsupported: SleepUnsupportedReason | null;
}
