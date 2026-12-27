import { authHttp, type AuthHttpClient } from "@/shared/lib/http";
import type { SleepSettings, SleepView } from "./sleep.model";

export class SleepApi {
  constructor(private authHttp: AuthHttpClient) {}

  get = (serverId: string): Promise<SleepView> => this.authHttp.get<SleepView>(`servers/${serverId}/sleep`);

  update = (serverId: string, settings: SleepSettings): Promise<SleepView> =>
    this.authHttp.put<SleepView>(`servers/${serverId}/sleep`, { json: settings });
}

export const sleepApi = new SleepApi(authHttp);
