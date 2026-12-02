import { ScheduledRunStatus } from "@shared/types/scheduler.types";

export const runBadge: Record<ScheduledRunStatus, "success" | "destructive" | "info" | "secondary"> = {
  [ScheduledRunStatus.SUCCESS]: "success",
  [ScheduledRunStatus.FAILED]: "destructive",
  [ScheduledRunStatus.RUNNING]: "info",
  [ScheduledRunStatus.SKIPPED]: "secondary",
};

const pad = (n: number) => String(n).padStart(2, "0");

/** Compact 20.10 14:05, the year rarely matters for a schedule */
export const shortDateTime = (timestamp: number) => {
  const d = new Date(timestamp);
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** 14:05:09 for step timings inside one run */
export const clockTime = (timestamp: number) => {
  const d = new Date(timestamp);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

/** IANA zone of this browser, so a typed time means the user's own clock */
export const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
