export const sleepKeys = {
  all: ["sleep"] as const,
  detail: (serverId: string) => [...sleepKeys.all, serverId] as const,
} as const;
