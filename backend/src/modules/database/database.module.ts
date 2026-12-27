import { Global, Module } from "@nestjs/common";
import { DatabaseSeeder } from "./database.seeder";
import { ApiKeysRepository } from "./repositories/api-keys.repository";
import { AuditLogsRepository } from "./repositories/audit-logs.repository";
import { AuthChallengesRepository } from "./repositories/auth-challenges.repository";
import { CompanionEventsRepository } from "./repositories/companion-events.repository";
import { CompanionMetricsRepository } from "./repositories/companion-metrics.repository";
import { CompanionSettingsRepository } from "./repositories/companion-settings.repository";
import { ConfigRepository } from "./repositories/config.repository";
import { ExtensionKvRepository } from "./repositories/extension-kv.repository";
import { ExtensionsRepository } from "./repositories/extensions.repository";
import { FtpCredentialsRepository } from "./repositories/ftp-credentials.repository";
import { MetricsRepository } from "./repositories/metrics.repository";
import { NetworksRepository } from "./repositories/networks.repository";
import { NotificationPrefsRepository } from "./repositories/notification-prefs.repository";
import { NotificationsRepository } from "./repositories/notifications.repository";
import { OtpCodesRepository } from "./repositories/otp-codes.repository";
import { RolesRepository } from "./repositories/roles.repository";
import { ScheduledTaskRunsRepository } from "./repositories/scheduled-task-runs.repository";
import { ScheduledTasksRepository } from "./repositories/scheduled-tasks.repository";
import { ServerFoldersRepository } from "./repositories/server-folders.repository";
import { ServerModpacksRepository } from "./repositories/server-modpacks.repository";
import { ServerModsRepository } from "./repositories/server-mods.repository";
import { ServerPluginsRepository } from "./repositories/server-plugins.repository";
import { ServerSleepRepository } from "./repositories/server-sleep.repository";
import { ServersRepository } from "./repositories/servers.repository";
import { TelegramUsersRepository } from "./repositories/telegram-users.repository";
import { UserSessionsRepository } from "./repositories/user-sessions.repository";
import { UsersRepository } from "./repositories/users.repository";
import { SshKeysRepository } from "./repositories/ssh-keys.repository";
import { SqliteProvider } from "./sqlite.provider";

@Global()
@Module({
  providers: [
    SqliteProvider,
    ConfigRepository,
    UsersRepository,
    RolesRepository,
    FtpCredentialsRepository,
    ServersRepository,
    ServerFoldersRepository,
    ServerPluginsRepository,
    ServerModsRepository,
    ServerModpacksRepository,
    ServerSleepRepository,
    SshKeysRepository,
    NetworksRepository,
    TelegramUsersRepository,
    OtpCodesRepository,
    UserSessionsRepository,
    ApiKeysRepository,
    ScheduledTasksRepository,
    ScheduledTaskRunsRepository,
    AuthChallengesRepository,
    AuditLogsRepository,
    MetricsRepository,
    CompanionSettingsRepository,
    CompanionMetricsRepository,
    CompanionEventsRepository,
    NotificationsRepository,
    NotificationPrefsRepository,
    ExtensionsRepository,
    ExtensionKvRepository,
    DatabaseSeeder,
  ],
  exports: [
    SqliteProvider,
    ConfigRepository,
    UsersRepository,
    RolesRepository,
    FtpCredentialsRepository,
    ServersRepository,
    ServerFoldersRepository,
    ServerPluginsRepository,
    ServerModsRepository,
    ServerModpacksRepository,
    ServerSleepRepository,
    SshKeysRepository,
    NetworksRepository,
    TelegramUsersRepository,
    OtpCodesRepository,
    UserSessionsRepository,
    ApiKeysRepository,
    ScheduledTasksRepository,
    ScheduledTaskRunsRepository,
    AuthChallengesRepository,
    AuditLogsRepository,
    MetricsRepository,
    CompanionSettingsRepository,
    CompanionMetricsRepository,
    CompanionEventsRepository,
    NotificationsRepository,
    NotificationPrefsRepository,
    ExtensionsRepository,
    ExtensionKvRepository,
    DatabaseSeeder,
  ],
})
export class DatabaseModule {}
