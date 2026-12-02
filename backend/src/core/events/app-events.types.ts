import type { IConfiguration } from "@/core/types/config";
import type { BackupJournalEntry } from "@shared/types/backup.types";
import type {
  CompanionEvent,
  CompanionStats,
} from "@shared/types/companion.types";
import type { ServerStatus } from "@shared/types/server/server.types";
import type {
  ContentUpdatesParams,
  SchedulerNotificationParams,
} from "@shared/types/notification.types";
import type { NotifyChannel } from "@shared/types/scheduler.types";
import type { ITask } from "@shared/types/task.types";

/** Internal domain events, not exposed to extensions */
export interface AppEventMap {
  "task.finished": { task: ITask };
  "server.status_changed": {
    serverId: string;
    serverName: string;
    status: ServerStatus;
  };
  "server.error": {
    serverId: string;
    serverName: string;
    errorType: string;
    severity: string;
  };
  "server.error_resolved": { serverId: string; errorType: string };
  "user.login": { userId: string; ip: string | null };
  /** One session was revoked or logged out, its sockets have to go */
  "session.revoked": { userId: string; sessionId: string };
  /** Every session of the user except the kept one was revoked */
  "user.sessions_revoked": { userId: string; exceptSessionId?: string };
  /** Levels, roles, servers or admin flag changed, open sockets are stale */
  "user.access_changed": { userId: string };
  "user.deleted": { userId: string };
  /** A key was deleted or its access changed, its sockets have to go */
  "api_key.changed": { userId: string; keyId: string };
  /** Every finished backup operation, written to the backup journal */
  "backup.operation": Omit<BackupJournalEntry, "id" | "createdAt" | "username">;
  "server.deleted": { serverId: string };
  /** A remote storage call failed on the driver level */
  "storage.unreachable": {
    storageId: string;
    storageName: string;
    error: string;
  };
  /** FTP password changed or removed, drop the open FTP sessions */
  "account.ftp_password_changed": { userId: string };
  /** Panel settings were saved */
  "config.changed": { before: IConfiguration; after: IConfiguration };
  "auth.locked": {
    policy: string;
    userId?: string;
    username?: string;
    ip: string | null;
    retryAfterSec: number;
  };
  /** Stats snapshot from the Kubek Companion plugin */
  "companion.stats": { serverId: string; stats: CompanionStats };
  /** Player and countdown events from the plugin */
  "companion.events": { serverId: string; events: CompanionEvent[] };
  /** TPS stayed low for a while */
  /** Finished stdout or stderr line, the scheduler matches console triggers */
  "server.console_line": { serverId: string; line: string };
  /** A notify step of a scheduler task */
  "scheduler.message": {
    params: SchedulerNotificationParams & { text: string };
    /** Users picked by the task, or everyone who can see the server */
    userIds: string[] | "server";
    channels: NotifyChannel[];
  };
  "scheduler.failed": {
    params: SchedulerNotificationParams & { error: string };
    ownerId: string;
  };
  "server.low_tps": { serverId: string; serverName: string; tps: number };
  /** Once per release, the version is remembered in the config */
  "panel.update_available": { version: string; currentVersion: string; url: string };
  /** Background check found new plugin or mod builds, once per build */
  "content.updates_available": ContentUpdatesParams;
}

export type AppEventName = keyof AppEventMap;

export type AppEventHandler<K extends AppEventName> = (
  payload: AppEventMap[K],
) => void | Promise<void>;
