export const worldMapKeys = {
  all: ["world-map"] as const,
  status: (serverId: string) => [...worldMapKeys.all, "status", serverId] as const,
  ticket: (serverId: string) => [...worldMapKeys.all, "ticket", serverId] as const,
} as const;
