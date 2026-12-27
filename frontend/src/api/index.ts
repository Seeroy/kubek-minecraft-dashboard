import { accountsApi } from "./accounts/accounts.api";
import { apiKeysApi } from "./api-keys/api-keys.api";
import { assistantApi } from "./assistant/assistant.api";
import { auditLogApi } from "./audit-log/audit-log.api";
import { authApi } from "./auth/auth.api";
import { backupsApi } from "./backups/backups.api";
import { companionApi } from "./companion/companion.api";
import { extensionsApi } from "./extensions/extensions.api";
import { filesApi } from "./files/files.api";
import { javaApi } from "./java/java.api";
import { kubekApi } from "./kubek/kubek.api";
import { playersApi } from "./players/players.api";
import { rolesApi } from "./roles/roles.api";
import { preferencesApi } from "./preferences/preferences.api";
import { modpacksApi } from "./modpacks/modpacks.api";
import { networksApi } from "./networks/networks.api";
import { modsApi, pluginsApi } from "./plugins/plugins.api";
import { schedulerApi } from "./scheduler/scheduler.api";
import { serverFoldersApi } from "./server-folders/server-folders.api";
import { serverTypesApi } from "./server-types/server-types.api";
import { serversApi } from "./servers/servers.api";
import { sessionsApi } from "./sessions/sessions.api";
import { sleepApi } from "./sleep/sleep.api";
import { statsApi } from "./stats/stats.api";
import { notificationsApi } from "./notifications/notifications.api";
import { systemMonitoringApi } from "./system-monitoring/system-monitoring.api";
import { tasksApi } from "./tasks/tasks.api";
import { telegramBotApi } from "./telegram-bot/telegram-bot.api";
import { twofaApi } from "./twofa/twofa.api";
import { worldMapApi } from "./world-map/world-map.api";

export const api = {
  auth: authApi,
  accounts: accountsApi,
  roles: rolesApi,
  kubek: kubekApi,
  java: javaApi,
  tasks: tasksApi,
  servers: serversApi,
  serverFolders: serverFoldersApi,
  serverTypes: serverTypesApi,
  files: filesApi,
  telegramBot: telegramBotApi,
  backups: backupsApi,
  sessions: sessionsApi,
  sleep: sleepApi,
  worldMap: worldMapApi,
  apiKeys: apiKeysApi,
  twofa: twofaApi,
  preferences: preferencesApi,
  plugins: pluginsApi,
  mods: modsApi,
  players: playersApi,
  companion: companionApi,
  modpacks: modpacksApi,
  networks: networksApi,
  scheduler: schedulerApi,
  systemMonitoring: systemMonitoringApi,
  auditLog: auditLogApi,
  extensions: extensionsApi,
  notifications: notificationsApi,
  assistant: assistantApi,
  stats: statsApi,
};

export type Api = typeof api;

export default api;

// Per-resource clients, models and helpers
export * from "./accounts";
export * from "./api-keys";
export * from "./assistant";
export * from "./audit-log";
export * from "./auth";
export * from "./backups";
export * from "./companion";
export * from "./sleep";
export * from "./world-map";
export * from "./extensions";
export * from "./files";
export * from "./java";
export * from "./kubek";
export * from "./players";
export * from "./roles";
export * from "./preferences";
export * from "./modpacks";
export * from "./networks";
export * from "./plugins";
export * from "./scheduler";
export * from "./server-folders";
export * from "./server-types";
export * from "./servers";
export * from "./sessions";
export * from "./stats";
export * from "./system-monitoring";
export * from "./tasks";
export * from "./telegram-bot";
export * from "./twofa";
