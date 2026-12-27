import { AccountsModule } from "@/modules/accounts/accounts.module";
import { ModsModule } from "@/modules/mods/mods.module";
import { PluginsModule } from "@/modules/plugins/plugins.module";
import { ServersModule } from "@/modules/servers/servers.module";
import { ServerTypesModule } from "@/modules/server-types/server-types.module";
import { Module } from "@nestjs/common";
import { WorldMapController } from "./world-map.controller";
import { WorldMapFilesController } from "./world-map-files.controller";
import { WorldMapService } from "./world-map.service";

@Module({
  imports: [
    AccountsModule,
    ServersModule,
    ServerTypesModule,
    PluginsModule,
    ModsModule,
  ],
  controllers: [WorldMapController, WorldMapFilesController],
  providers: [WorldMapService],
})
export class WorldMapModule {}
