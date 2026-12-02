import { ServerAccessGuard } from "@/modules/auth/guards/server-access.guard";
import { BackupsModule } from "@/modules/backups/backups.module";
import { CompanionModule } from "@/modules/companion/companion.module";
import { ConfigModule } from "@/modules/config/config.module";
import { MetricsHistoryModule } from "@/modules/metrics-history/metrics-history.module";
import { Module } from "@nestjs/common";
import { CronRegistrar } from "./cron-registrar";
import { MessengerClient } from "./engine/messenger-client";
import { ServerProbeService } from "./engine/server-probe.service";
import { TriggerEngine } from "./engine/trigger-engine";
import { ScheduledTaskExecutor } from "./scheduled-task-executor";
import { ScheduledTasksController } from "./scheduled-tasks.controller";
import { ScheduledTasksService } from "./scheduled-tasks.service";
import { WebhookClient } from "./webhook-client";

@Module({
  imports: [BackupsModule, CompanionModule, ConfigModule, MetricsHistoryModule],
  controllers: [ScheduledTasksController],
  providers: [
    ScheduledTasksService,
    ScheduledTaskExecutor,
    CronRegistrar,
    WebhookClient,
    MessengerClient,
    ServerProbeService,
    TriggerEngine,
    ServerAccessGuard,
  ],
  exports: [ScheduledTasksService],
})
export class ScheduledTasksModule {}
