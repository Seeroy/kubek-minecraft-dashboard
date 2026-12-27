import { ApiErrorResponses } from "@/core/decorators/api-error-responses.decorator";
import { Audit } from "@/modules/audit-log/audit.decorator";
import { CheckServerAccess } from "@/modules/auth/decorators/check-server-access.decorator";
import { RequireAccess } from "@/modules/auth/decorators/require-access.decorator";
import { AccessGuard } from "@/modules/auth/guards/access.guard";
import { BearerAuthGuard } from "@/modules/auth/guards/bearer.guard";
import { ServerAccessGuard } from "@/modules/auth/guards/server-access.guard";
import { serverAudit } from "@/modules/servers/servers.audit";
import { Body, Controller, Get, Param, Put, UseGuards } from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger";
import { AccessArea } from "@shared/access/areas";
import { AuditAction } from "@shared/types/audit.types";
import { SleepSettingsDto, SleepViewDto } from "./dto/sleep.dto";
import { SleepService } from "./sleep.service";

@ApiTags("Sleep mode")
@ApiBearerAuth()
@Controller("api/servers")
@UseGuards(BearerAuthGuard, AccessGuard, ServerAccessGuard)
export class SleepController {
  constructor(private readonly sleep: SleepService) {}

  @Get(":id/sleep")
  @ApiOperation({ summary: "Sleep mode settings and state" })
  @CheckServerAccess("id")
  @RequireAccess(AccessArea.SETTINGS, "read")
  @ApiOkResponse({ type: SleepViewDto })
  @ApiErrorResponses([401, 403, 404])
  get(@Param("id") id: string): SleepViewDto {
    return this.sleep.view(id);
  }

  @Put(":id/sleep")
  @ApiOperation({ summary: "Change sleep mode settings" })
  @CheckServerAccess("id")
  @RequireAccess(AccessArea.SETTINGS, "write")
  @ApiOkResponse({ type: SleepViewDto })
  @ApiErrorResponses([400, 401, 403, 404])
  @Audit(serverAudit(AuditAction.SERVER_SETTINGS_UPDATE))
  update(
    @Param("id") id: string,
    @Body() body: SleepSettingsDto,
  ): Promise<SleepViewDto> {
    return this.sleep.update(id, body);
  }
}
