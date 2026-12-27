import { ApiProperty } from "@nestjs/swagger";
import type {
  WorldMapState,
  WorldMapStatus,
} from "@shared/types/world-map.types";

const STATES: WorldMapState[] = [
  "unsupported",
  "not_installed",
  "needs_start",
  "needs_consent",
  "rendering",
  "ready",
];

export class WorldMapStatusDto implements WorldMapStatus {
  @ApiProperty({ enum: STATES })
  state: WorldMapState;

  @ApiProperty()
  running: boolean;
}

export class WorldMapInstallDto {
  @ApiProperty()
  taskId: string;
}

export class WorldMapTicketDto {
  @ApiProperty({ description: "Path of the map page below the API root" })
  path: string;
}
