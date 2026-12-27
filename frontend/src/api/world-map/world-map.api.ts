import { authHttp, type AuthHttpClient } from "@/shared/lib/http";
import type { WorldMapInstall, WorldMapStatus, WorldMapTicket } from "./world-map.model";

export class WorldMapApi {
  constructor(private authHttp: AuthHttpClient) {}

  private base = (serverId: string) => `servers/${serverId}/world-map`;

  getStatus = (serverId: string): Promise<WorldMapStatus> => this.authHttp.get<WorldMapStatus>(this.base(serverId));

  openTicket = (serverId: string): Promise<WorldMapTicket> => this.authHttp.post<WorldMapTicket>(`${this.base(serverId)}/ticket`);

  install = (serverId: string): Promise<WorldMapInstall> => this.authHttp.post<WorldMapInstall>(`${this.base(serverId)}/install`);

  acceptDownload = (serverId: string): Promise<WorldMapStatus> => this.authHttp.post<WorldMapStatus>(`${this.base(serverId)}/accept-download`);
}

export const worldMapApi = new WorldMapApi(authHttp);
