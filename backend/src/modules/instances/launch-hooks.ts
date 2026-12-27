import { Injectable } from "@nestjs/common";

type LaunchHook = (serverId: string) => Promise<void>;
/** true when there was something to call off */
type ReleaseHook = (serverId: string) => Promise<boolean>;

/** Work tied to the start of a server process or to a stop without one */
@Injectable()
export class LaunchHooks {
  private readonly launchHooks: LaunchHook[] = [];
  private readonly releaseHooks: ReleaseHook[] = [];

  register(hook: LaunchHook): void {
    this.launchHooks.push(hook);
  }

  onRelease(hook: ReleaseHook): void {
    this.releaseHooks.push(hook);
  }

  /** Has to finish before any server process starts */
  async run(serverId: string): Promise<void> {
    for (const hook of this.launchHooks) await hook(serverId);
  }

  /** Stop asked while nothing runs, e.g. a sleeping server */
  async release(serverId: string): Promise<boolean> {
    let released = false;
    for (const hook of this.releaseHooks) {
      released = (await hook(serverId)) || released;
    }
    return released;
  }
}
