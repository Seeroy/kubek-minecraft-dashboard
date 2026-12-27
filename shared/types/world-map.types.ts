/**
 * unsupported: the core takes neither plugins nor mods
 * needs_start: BlueMap writes its config on the first server start
 * needs_consent: BlueMap may not download the Mojang client files yet
 */
export type WorldMapState =
  | "unsupported"
  | "not_installed"
  | "needs_start"
  | "needs_consent"
  | "rendering"
  | "ready";

export interface WorldMapStatus {
  state: WorldMapState;
  running: boolean;
}
