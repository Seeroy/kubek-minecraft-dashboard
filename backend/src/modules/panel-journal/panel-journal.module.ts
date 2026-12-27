import { DatabaseModule } from "@/modules/database/database.module";
import { InstancesModule } from "@/modules/instances/instances.module";
import { MetricsHistoryModule } from "@/modules/metrics-history/metrics-history.module";
import { Module } from "@nestjs/common";
import { PanelJournalService } from "./panel-journal.service";

@Module({
  imports: [DatabaseModule, InstancesModule, MetricsHistoryModule],
  providers: [PanelJournalService],
})
export class PanelJournalModule {}
