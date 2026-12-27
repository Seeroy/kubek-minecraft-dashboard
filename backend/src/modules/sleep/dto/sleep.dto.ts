import { ApiProperty } from "@nestjs/swagger";
import {
  IsBoolean,
  IsInt,
  IsString,
  Max,
  MaxLength,
  Min,
} from "class-validator";
import type {
  ServerSleepSettings,
  ServerSleepView,
  SleepUnsupportedReason,
} from "@shared/types/sleep.types";

export class SleepSettingsDto implements ServerSleepSettings {
  @ApiProperty()
  @IsBoolean()
  enabled: boolean;

  @ApiProperty({ minimum: 1, maximum: 1440 })
  @IsInt()
  @Min(1)
  @Max(1440)
  idleMinutes: number;

  @ApiProperty()
  @IsBoolean()
  whitelistOnly: boolean;

  @ApiProperty({ maxLength: 200 })
  @IsString()
  @MaxLength(200)
  message: string;

  @ApiProperty({ maxLength: 100 })
  @IsString()
  @MaxLength(100)
  note: string;
}

export class SleepViewDto extends SleepSettingsDto implements ServerSleepView {
  @ApiProperty()
  sleeping: boolean;

  @ApiProperty({ type: Number, nullable: true })
  lastStartSeconds: number | null;

  @ApiProperty({ type: String, nullable: true, enum: ["protocol", "docker"] })
  unsupported: SleepUnsupportedReason | null;
}
