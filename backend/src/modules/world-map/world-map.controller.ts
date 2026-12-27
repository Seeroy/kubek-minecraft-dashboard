import { ApiErrorResponses } from "@/core/decorators/api-error-responses.decorator";
import { Audit } from "@/modules/audit-log/audit.decorator";
import { CheckServerAccess } from "@/modules/auth/decorators/check-server-access.decorator";
import { CurrentUser } from "@/modules/auth/decorators/current-user.decorator";
import { RequireAccess } from "@/modules/auth/decorators/require-access.decorator";
import { AccessGuard } from "@/modules/auth/guards/access.guard";
import { BearerAuthGuard } from "@/modules/auth/guards/bearer.guard";
import { ServerAccessGuard } from "@/modules/auth/guards/server-access.guard";
import { serverAudit } from "@/modules/servers/servers.audit";
import { Controller, Get, Param, Post, UseGuards } from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger";
import { AccessArea } from "@shared/access/areas";
import { AuditAction } from "@shared/types/audit.types";
import type { IUser } from "@shared/types/user.types";
import {
  WorldMapInstallDto,
  WorldMapStatusDto,
  WorldMapTicketDto,
} from "./dto/world-map.dto";
import { WorldMapService } from "./world-map.service";

@ApiTags("World map")
@ApiBearerAuth()
@Controller("api/servers")
@UseGuards(BearerAuthGuard, AccessGuard, ServerAccessGuard)
export class WorldMapController {
  constructor(private readonly worldMap: WorldMapService) {}

  @Get(":id/world-map")
  @ApiOperation({ summary: "State of the BlueMap world map" })
  @CheckServerAccess("id")
  @RequireAccess(AccessArea.FILES, "read")
  @ApiOkResponse({ type: WorldMapStatusDto })
  @ApiErrorResponses([401, 403, 404])
  status(@Param("id") id: string): Promise<WorldMapStatusDto> {
    return this.worldMap.status(id);
  }

  @Post(":id/world-map/ticket")
  @ApiOperation({ summary: "Temporary address of the map page" })
  @CheckServerAccess("id")
  @RequireAccess(AccessArea.FILES, "read")
  @ApiCreatedResponse({ type: WorldMapTicketDto })
  @ApiErrorResponses([401, 403, 404])
  ticket(
    @Param("id") id: string,
    @CurrentUser() user: IUser,
  ): WorldMapTicketDto {
    return { path: `world-map/${this.worldMap.openTicket(user.id, id)}/` };
  }

  @Post(":id/world-map/install")
  @ApiOperation({ summary: "Install BlueMap from Modrinth" })
  @CheckServerAccess("id")
  @RequireAccess(AccessArea.CONTENT, "write")
  @ApiCreatedResponse({ type: WorldMapInstallDto })
  @ApiErrorResponses([400, 401, 403, 404])
  @Audit(serverAudit(AuditAction.CONTENT_INSTALL))
  install(
    @Param("id") id: string,
    @CurrentUser() user: IUser,
  ): Promise<WorldMapInstallDto> {
    return this.worldMap.install(user.id, id);
  }

  @Post(":id/world-map/accept-download")
  @ApiOperation({ summary: "Let BlueMap download the Mojang client files" })
  @CheckServerAccess("id")
  @RequireAccess(AccessArea.SETTINGS, "write")
  @ApiCreatedResponse({ type: WorldMapStatusDto })
  @ApiErrorResponses([400, 401, 403, 404])
  @Audit(serverAudit(AuditAction.SERVER_SETTINGS_UPDATE))
  accept(@Param("id") id: string): Promise<WorldMapStatusDto> {
    return this.worldMap.accept(id);
  }
}
