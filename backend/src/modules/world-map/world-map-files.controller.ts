import { Controller, Get, Param, Req, Res } from "@nestjs/common";
import { ApiExcludeController } from "@nestjs/swagger";
import type { Request, Response } from "express";
import { secureMapHeaders, sendMapFile } from "./map-response";
import { WorldMapService } from "./world-map.service";

/** The map page itself, the ticket in the path stands for the login */
@ApiExcludeController()
@Controller("api/world-map")
export class WorldMapFilesController {
  constructor(private readonly worldMap: WorldMapService) {}

  @Get(":ticket{/*path}")
  async file(
    @Param("ticket") ticket: string,
    @Param("path") segments: string[] | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    secureMapHeaders(res);
    const target = await this.worldMap.ticketRoot(ticket);
    if (!target) {
      res.status(404).end();
      return;
    }
    const path = (segments ?? []).join("/");
    // Relative links of the page need the trailing slash
    if (!path && !req.path.endsWith("/")) {
      res.redirect(`${ticket}/`);
      return;
    }
    const live = await this.worldMap.live(target.serverId, path);
    if (live !== null) {
      res.type("application/json").send(live);
      return;
    }
    if (await sendMapFile(res, target.root, path)) return;
    // Empty tiles are normal, a 404 for each floods the browser console
    res.status(path.startsWith("maps/") ? 204 : 404).end();
  }
}
