import { checkSubnetAccess } from "@/core/utils/subnets";
import type { AccountsService } from "@/modules/accounts/accounts.service";
import type { FtpPasswordService } from "@/modules/accounts/ftp-password.service";
import type { ConfigService } from "@/modules/config/config.service";
import { ipKey } from "@/modules/rate-limit/ip-key";
import {
  loginKey,
  type RateLimitService,
} from "@/modules/rate-limit/rate-limit.service";
import { AccessArea } from "@shared/access/areas";
import { can } from "@shared/access/can";
import type { Logger } from "@nestjs/common";

export interface FileLoginDeps {
  accounts: AccountsService;
  ftpPasswords: FtpPasswordService;
  config: ConfigService;
  rateLimit: RateLimitService;
  logger: Logger;
}

export function subnetAllowed(
  config: ConfigService,
  ip: string | null,
): boolean {
  return checkSubnetAccess(config.get("subnetsAccessRestriction"), ip).allowed;
}

/**
 * Login for FTP and SFTP: the panel login limits apply, only the file access
 * password works. Returns the user id
 */
export function authenticateFileLogin(
  { accounts, ftpPasswords, config, rateLimit, logger }: FileLoginDeps,
  username: string,
  password: string,
  ip: string | null,
): string | null {
  if (!username || !subnetAllowed(config, ip)) return null;
  const key = loginKey(ip, username);
  const name = username.toLowerCase();
  // Throws while locked, the caller rejects the login
  rateLimit.hit("login.ip", ipKey(ip));
  rateLimit.check("login", key);
  rateLimit.check("login.user", name);

  const user = accounts.findByUsername(username);
  // Unknown users go through the same compare
  const valid = ftpPasswords.verify(user?.id ?? "", password);
  if (!user || !valid) {
    rateLimit.fail("login", key, { username, ip });
    rateLimit.fail("login.user", name, { username, ip });
    return null;
  }
  rateLimit.succeed("login", key);
  rateLimit.succeed("login.user", name);

  if (!can(user, AccessArea.FILES, "read")) {
    logger.warn(`File access login of ${username} without files access`);
    return null;
  }
  return user.id;
}

/**
 * Login by SSH key, the signature is already checked. No rate limit, a key
 * can't be guessed and clients offer several before the right one
 */
export function authorizeKeyLogin(
  { accounts, config }: Pick<FileLoginDeps, "accounts" | "config">,
  username: string,
  ip: string | null,
): string | null {
  if (!username || !subnetAllowed(config, ip)) return null;
  const user = accounts.findByUsername(username);
  return user && can(user, AccessArea.FILES, "read") ? user.id : null;
}
