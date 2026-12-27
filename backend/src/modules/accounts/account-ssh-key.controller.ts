import { ApiErrorResponses } from "@/core/decorators/api-error-responses.decorator";
import { AppEventsService } from "@/core/events/app-events.service";
import { Audit, auditNote } from "@/modules/audit-log/audit.decorator";
import { CurrentUser } from "@/modules/auth/decorators/current-user.decorator";
import { RequireAccess } from "@/modules/auth/decorators/require-access.decorator";
import { SessionOnly } from "@/modules/auth/decorators/session-only.decorator";
import { AccessGuard } from "@/modules/auth/guards/access.guard";
import { BearerAuthGuard } from "@/modules/auth/guards/bearer.guard";
import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger";
import { AccessArea } from "@shared/access/areas";
import { AuditAction, AuditCategory } from "@shared/types/audit.types";
import type { IUser } from "@shared/types/user.types";
import type { Request } from "express";
import { currentUsername } from "./accounts.params";
import { SshKeyIssuedDto, SshKeyStatusDto } from "./dto/ssh-key.dto";
import { SshKeyService } from "./ssh-key.service";

@ApiTags("Accounts")
@ApiBearerAuth()
@Controller("api/accounts/me/ssh-key")
@UseGuards(BearerAuthGuard, AccessGuard)
// The key logs in as the full account, an API key must not hand that out
@SessionOnly()
export class AccountSshKeyController {
  constructor(
    private readonly sshKeys: SshKeyService,
    private readonly events: AppEventsService,
  ) {}

  @Get()
  @ApiOperation({ summary: "Whether the current user signs in to SFTP by key" })
  @RequireAccess(AccessArea.FILES, "read")
  @ApiOkResponse({ type: SshKeyStatusDto })
  @ApiErrorResponses([401, 403])
  status(@CurrentUser() user: IUser): SshKeyStatusDto {
    return { setAt: this.sshKeys.find(user.id)?.setAt ?? null };
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Issue a new SSH key pair",
    description: "SFTP stops taking the password and any older key",
  })
  @RequireAccess(AccessArea.FILES, "read")
  @ApiOkResponse({ type: SshKeyIssuedDto })
  @ApiErrorResponses([401, 403])
  @Audit({
    action: AuditAction.ACCOUNT_SSH_KEY_SET,
    category: AuditCategory.ACCOUNT,
    resourceType: "account",
    resolve: ({ req }) => ({ resourceName: currentUsername(req) }),
  })
  issue(@CurrentUser() user: IUser, @Req() req: Request): SshKeyIssuedDto {
    auditNote(req, { resourceId: user.id });
    const issued = this.sshKeys.issue(user.id);
    this.events.emit("account.ftp_password_changed", { userId: user.id });
    return issued;
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: "Remove the SSH key, SFTP takes the password again",
  })
  @RequireAccess(AccessArea.FILES, "read")
  @ApiNoContentResponse()
  @ApiErrorResponses([401, 403])
  @Audit({
    action: AuditAction.ACCOUNT_SSH_KEY_REMOVE,
    category: AuditCategory.ACCOUNT,
    resourceType: "account",
    resolve: ({ req }) => ({ resourceName: currentUsername(req) }),
  })
  remove(@CurrentUser() user: IUser, @Req() req: Request): void {
    auditNote(req, { resourceId: user.id });
    this.sshKeys.remove(user.id);
    this.events.emit("account.ftp_password_changed", { userId: user.id });
  }
}
