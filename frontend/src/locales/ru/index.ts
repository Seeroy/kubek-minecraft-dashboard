import type { TranslationDictionary } from "../../locales/types";
import { auditLogTranslations } from "./modules/auditLog";
import { authTranslations } from "./modules/auth";
import { backupsTranslations } from "./modules/backups";
import { commandPaletteTranslations } from "./modules/commandPalette";
import { commonModalsTranslations } from "./modules/commonModals";
import { componentsTranslations } from "./modules/components";
import { consoleTranslations } from "./modules/console";
import { dashboardTranslations } from "./modules/dashboard";
import { diagnosticsTranslations } from "./modules/diagnostics";
import { catalogTranslations } from "./modules/catalog";
import { extensionsTranslations } from "./modules/extensions";
import { filesTranslations } from "./modules/files";
import { javaManagerTranslations } from "./modules/javaManager";
import { logViewerTranslations } from "./modules/logViewer";
import { contentTranslations } from "./modules/content";
import { modpacksTranslations } from "./modules/modpacks";
import { modsTranslations } from "./modules/mods";
import { networksTranslations } from "./modules/networks";
import { newServerModalTranslations } from "./modules/newServerModal";
import { assistantTranslations } from "./modules/assistant";
import { companionTranslations } from "./modules/companion";
import { inboxTranslations } from "./modules/inbox";
import { notificationsTranslations } from "./modules/notifications";
import { oobeTranslations } from "./modules/oobe";
import { playersTranslations } from "./modules/players";
import { pluginsTranslations } from "./modules/plugins";
import { schedulerTranslations } from "./modules/scheduler";
import { serverSettingsTranslations } from "./modules/serverSettings";
import { worldMapTranslations } from "./modules/worldMap";
import { serverTypesTranslations } from "./modules/serverTypes";
import { settingsTranslations } from "./modules/settings";
import { sharedTranslations } from "./modules/shared";
import { sidebarTranslations } from "./modules/sidebar";
import { socketsTranslations } from "./modules/sockets";
import { systemMonitoringTranslations } from "./modules/systemMonitoring";
import { whatsNewTranslations } from "./modules/whatsNew";

export const ruTranslations: TranslationDictionary = {
  common: {
    code: "ru",
    name: "Русский",
    author: "Kubek Team",
  },
  modules: {
    plugins: pluginsTranslations,
    players: playersTranslations,
    mods: modsTranslations,
    modpacks: modpacksTranslations,
    networks: networksTranslations,
    content: contentTranslations,
    auth: authTranslations,
    backups: backupsTranslations,
    components: componentsTranslations,
    console: consoleTranslations,
    files: filesTranslations,
    javaManager: javaManagerTranslations,
    newServerModal: newServerModalTranslations,
    notifications: notificationsTranslations,
    inbox: inboxTranslations,
    companion: companionTranslations,
    assistant: assistantTranslations,
    oobe: oobeTranslations,
    serverSettings: serverSettingsTranslations,
    worldMap: worldMapTranslations,
    settings: settingsTranslations,
    shared: sharedTranslations,
    sidebar: sidebarTranslations,
    sockets: socketsTranslations,
    systemMonitoring: systemMonitoringTranslations,
    scheduler: schedulerTranslations,
    logViewer: logViewerTranslations,
    commonModals: commonModalsTranslations,
    commandPalette: commandPaletteTranslations,
    diagnostics: diagnosticsTranslations,
    dashboard: dashboardTranslations,
    auditLog: auditLogTranslations,
    catalog: catalogTranslations,
    extensions: extensionsTranslations,
    serverTypes: serverTypesTranslations,
    whatsNew: whatsNewTranslations,
  },
};
