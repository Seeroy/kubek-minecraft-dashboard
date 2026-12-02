import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import type {
  ConditionSet,
  ScheduledTaskInput,
  SchedulerStep,
  SchedulerTaskOptions,
  SchedulerTrigger,
} from "@shared/types/scheduler.types";
import {
  IsArray,
  IsBoolean,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from "class-validator";

/** Shape only, task-schema.ts checks the rest */
export class SaveScheduledTaskDto implements ScheduledTaskInput {
  @ApiProperty({ description: "Display name", example: "Nightly restart" })
  @IsString()
  @MaxLength(120)
  name: string;

  @ApiProperty({ description: "Whether the task is enabled", example: true })
  @IsBoolean()
  enabled: boolean;

  @ApiPropertyOptional({
    description: "IANA timezone for schedules and time windows",
    example: "Europe/Moscow",
    nullable: true,
  })
  @IsOptional()
  @IsString()
  timezone?: string | null;

  @ApiProperty({
    description: "When the task runs, see SchedulerTrigger in shared types",
    type: "array",
    items: { type: "object", additionalProperties: true },
  })
  @IsArray()
  triggers: SchedulerTrigger[];

  @ApiPropertyOptional({
    description: "Checks every run has to pass, see ConditionSet",
    type: "object",
    additionalProperties: true,
  })
  @IsOptional()
  @IsObject()
  conditions?: ConditionSet;

  @ApiProperty({
    description: "What the task does, see SchedulerStep",
    type: "array",
    items: { type: "object", additionalProperties: true },
  })
  @IsArray()
  steps: SchedulerStep[];

  @ApiPropertyOptional({
    description: "Cooldown and failure alerts",
    type: "object",
    additionalProperties: true,
  })
  @IsOptional()
  @IsObject()
  options?: SchedulerTaskOptions;
}

export class PreviewCronDto {
  @ApiProperty({
    description: "Cron expression to preview",
    example: "0 3 * * *",
  })
  @IsString()
  @MaxLength(120)
  expression: string;

  @ApiPropertyOptional({
    description: "IANA timezone",
    example: "Europe/Moscow",
  })
  @IsOptional()
  @IsString()
  timezone?: string;
}
