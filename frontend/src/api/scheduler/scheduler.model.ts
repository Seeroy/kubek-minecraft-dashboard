import type { IScheduledTaskRun, ScheduledTaskInput } from "@shared/types/scheduler.types";
import type { components } from "../types";

export type {
  IScheduledTask,
  IScheduledTaskRun,
  ScheduledRunStatus,
  ScheduledTaskInput,
} from "@shared/types/scheduler.types";

// The trees inside a task are typed by the shared model, the OpenAPI schema keeps them open
export type CreateScheduledTaskRequest = ScheduledTaskInput;
export type UpdateScheduledTaskRequest = ScheduledTaskInput;
export type PreviewCronRequest = components["schemas"]["PreviewCronDto"];
export type PreviewCronResponse =
  components["schemas"]["CronPreviewResponseDto"];

export interface RunsListResponse {
  items: IScheduledTaskRun[];
  total: number;
}
