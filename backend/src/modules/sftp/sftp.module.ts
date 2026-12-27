import { AccountsModule } from "@/modules/accounts/accounts.module";
import { ServersModule } from "@/modules/servers/servers.module";
import { Module } from "@nestjs/common";
import { SftpService } from "./sftp.service";

@Module({
  imports: [AccountsModule, ServersModule],
  providers: [SftpService],
})
export class SftpModule {}
