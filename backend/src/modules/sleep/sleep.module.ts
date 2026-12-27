import { DatabaseModule } from "@/modules/database/database.module";
import { ServersModule } from "@/modules/servers/servers.module";
import { ServerTypesModule } from "@/modules/server-types/server-types.module";
import { WsModule } from "@/ws/ws.module";
import { Module } from "@nestjs/common";
import { SleepController } from "./sleep.controller";
import { SleepService } from "./sleep.service";

@Module({
  imports: [DatabaseModule, ServersModule, ServerTypesModule, WsModule],
  controllers: [SleepController],
  providers: [SleepService],
})
export class SleepModule {}
