import type { IConfiguration } from "@/core/types/config";
import { diffChanges } from "@/modules/audit-log/audit-diff";
import type { AuditResolved } from "@/modules/audit-log/audit.decorator";
import { AuditAction } from "@shared/types/audit.types";
import { INTERNAL_KEYS, SECRET_PATHS } from "./config-view";

const IGNORED = [...INTERNAL_KEYS, "secrets", "configVersion"];

const FILE_SERVICES = [
  {
    field: "ftpd.enabled",
    resourceType: "ftp",
    on: AuditAction.FTP_ENABLE,
    off: AuditAction.FTP_DISABLE,
  },
  {
    field: "sftpd.enabled",
    resourceType: "sftp",
    on: AuditAction.SFTP_ENABLE,
    off: AuditAction.SFTP_DISABLE,
  },
];

/** Settings diff, toggling a file service is recorded as its own action */
export function configAudit(
  before: IConfiguration,
  after: IConfiguration,
): AuditResolved {
  const changes = diffChanges(before, after, {
    secrets: SECRET_PATHS,
    ignore: IGNORED,
  });
  for (const { field, resourceType, on, off } of FILE_SERVICES) {
    const toggle = changes.find((change) => change.field === field);
    if (toggle) {
      return { action: toggle.to ? on : off, resourceType, changes };
    }
  }
  return { changes };
}
