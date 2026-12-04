export const en = {
  common: {
    linkFirst: "🔗 Please link your account first using /start",
    error: "❌ An error occurred. Please try again.",
    unknownCommand: "❓ Unknown command. Use /help to see available commands.",
  },
  start: {
    welcomeBack:
      "👋 Welcome back! Your Telegram is linked to your Kubek account.",
    welcomeNew:
      "🚀 <b>Welcome to the Kubek bot!</b> 🎮\n\n" +
      "🔗 To link your Telegram with your Kubek account, open the panel settings, copy the OTP code and send it here.",
  },
  help: {
    text: (p: { assistant?: boolean }) =>
      "🤖 <b>Commands</b>\n\n" +
      "🚀 /start - link or check your account\n" +
      "❓ /help - show this message\n" +
      "🖥️ /servers - list your servers\n" +
      "📊 /status &lt;id&gt; - server status &amp; controls\n" +
      "🌐 /language - change language\n" +
      (p.assistant ? "🆕 /new - new chat with the AI assistant\n" : "") +
      "🔗 /unlink - unlink your Telegram account" +
      (p.assistant ? "\n\n💬 Any other message goes to the AI assistant, if it is on in the panel. Photos and text files like configs and logs work too" : ""),
  },
  menu: {
    text: "🎮 <b>Kubek Bot</b>\n\nChoose an action below 👇",
  },
  commands: {
    new: "Start a new chat with the AI assistant",
    start: "Link or check your account",
    help: "Show available commands",
    servers: "List your servers",
    language: "Change language",
    unlink: "Unlink your account",
    status: "Server status by id",
  },
  servers: {
    none: "📭 You have no accessible servers.",
    title: (p: { page: number; total: number }) =>
      `🎮 <b>Servers</b> · page ${p.page}/${p.total}`,
    fetchError: "❌ Failed to fetch servers. Please try again later.",
    invalidPage: "❌ Invalid page number.",
    columns: { name: "Server", status: "Status", version: "Version" },
  },
  status: {
    usage: "📝 Usage: /status &lt;server_id&gt;",
    notFound: "🔍 Server not found.",
    noPermissionView: "🚫 You do not have permission to view this server.",
    fetchError: "❌ Failed to fetch server status. Please try again later.",
    labels: {
      status: "Status",
      type: "Type",
      core: "Core",
      version: "Version",
      started: "Started",
    },
  },
  actions: {
    noPermissionManage: "🚫 You do not have permission to manage this server.",
    success: (p: { name: string; action: string }) =>
      `✅ "${p.name}": ${p.action} command sent! 🚀`,
    failed: (p: { action: string }) =>
      `❌ Failed to ${p.action} the server. Please try again later.`,
  },
  unlink: {
    notLinked: "🔗 Your account is not linked.",
    done: "🔌 Your Telegram account has been unlinked from Kubek.",
  },
  otp: {
    invalid: "❌ Invalid or expired OTP code.",
    tooMany: (p: { minutes: number }) =>
      `⛔ Too many wrong codes. Try again in ${p.minutes} min.`,
    accountLinkedElsewhere:
      "❌ This Kubek account is already linked to another Telegram account.",
    telegramLinkedElsewhere:
      "❌ This Telegram account is already linked to another Kubek account.",
    success: "✅ Your Telegram account has been linked to Kubek! 🎉",
    failed: "❌ Failed to link account. Please try again.",
  },
  language: {
    choose: "🌐 Choose your language:",
    changed: "✅ Language updated.",
  },
  buttons: {
    openRelease: "🔗 Open release",
    prev: "◀️ Prev",
    next: "Next ▶️",
    refresh: "🔄 Refresh",
    mainMenu: "🏠 Menu",
    serverList: "📋 Servers",
    start: "▶️ Start",
    stop: "⏹️ Stop",
    restart: "🔄 Restart",
    language: "🌐 Language",
    createServer: "➕ New server",
    cancel: "✖️ Cancel",
    confirm: "✅ Create",
    open: "Open",
    copyAddress: "📋 Address",
    copyId: "🆔 ID",
    openStatus: "📊 Status",
    retry: "🔁 Retry",
  },
  security: {
    notMe: "🚫 It wasn't me",
    confirm:
      "⚠️ Sign out every session of this account? Whoever signed in will be logged out, and so will you. Then change the password in the panel",
    confirmRevoke: "🚫 Sign out everywhere",
    revoked: "✅ All sessions are closed. Change the password in the panel",
    kept: "Nothing changed",
    notOwner: "Only the account owner can do this",
  },
  backupRetry: {
    started: (p: { name: string }) => `🔁 Backup "${p.name}" started again`,
    noPermission: "🚫 You cannot create backups on this server",
    notFound: "The backup is gone, start a new one in the panel",
    failed: (p: { error: string }) => `❌ Could not retry: ${p.error}`,
  },
  twofa: {
    request: (p: { username: string; ip: string; ua: string }) =>
      `🔐 <b>Login request</b>\n\n👤 ${p.username}\n🌐 IP: <code>${p.ip}</code>\n🖥️ UA: <code>${p.ua}</code>\n\nApprove or deny within 3 minutes.`,
    title: "🔐 Login request",
    hint: "Approve or deny within 3 minutes.",
    labels: { account: "Account", ip: "IP", browser: "Browser", time: "Time" },
    approve: "✅ Approve",
    deny: "❌ Deny",
    approved: "✅ Login approved",
    denied: "❌ Login denied",
    approvedShort: "✅ Approved",
    deniedShort: "❌ Denied",
    serviceUnavailable: "❌ Service unavailable",
    errors: {
      not_found: "❌ Request not found",
      expired: "⌛ Request expired",
      denied: "❌ Already denied",
      consumed: "✅ Already approved",
      approved: "✅ Already approved",
      forbidden: "🚫 No access",
      wrong_method: "❌ Wrong method",
      no_user: "❌ Account not found",
      generic: "❌ Error",
    },
  },
  wizard: {
    noPermission: "🚫 You do not have permission to create servers.",
    enterName: "🆕 <b>New server</b>\n\nSend a name for the new server:",
    nameEmpty: "❌ The name cannot be empty. Send another one:",
    nameTaken: "❌ A server with this name already exists. Send another one:",
    namePlaceholder: "Server name",
    chooseBlueprint: "⚙️ Choose the server type:",
    loadingVersions: "⏳ Loading versions…",
    noVersions: "❌ No versions are available for this server type right now.",
    chooseVersion: "🏷️ Choose the version:",
    confirm: (p: { name: string; blueprint: string; version: string }) =>
      `🧾 <b>Confirm creation</b>\n\n📛 Name: <b>${p.name}</b>\n⚙️ Type: ${p.blueprint}\n🏷️ Version: ${p.version}`,
    creating: "🚀 Creation started!",
    cancelled: "✖️ Server creation cancelled.",
    created: (p: { name: string }) => `✅ Server "${p.name}" is ready! 🎉`,
    failed: (p: { error: string }) => `❌ Creation failed: ${p.error}`,
    progress: (p: { name: string; bar: string; progress: number }) =>
      `🚀 Creating "${p.name}"…\n<code>${p.bar} ${p.progress}%</code>`,
  },
  notify: {
    serverStatus: (p: { name: string; status: string }) =>
      `🖥️ <b>${p.name}</b>: ${p.status}`,
    serverError: (p: { name: string; error: string }) =>
      `🚨 <b>${p.name}</b>: error <code>${p.error}</code>`,
    lowTps: (p: { name: string; tps: string }) =>
      `🐢 <b>${p.name}</b> is lagging: TPS <code>${p.tps}</code>`,
    schedulerMessage: (p: { name: string; task: string; text: string }) =>
      `📌 <b>${p.name}</b> · ${p.task}\n${p.text}`,
    schedulerFailed: (p: { name: string; task: string; error: string }) =>
      `⏰ <b>${p.name}</b>: task <b>${p.task}</b> failed\n<code>${p.error}</code>`,
    login: (p: { username: string; ip: string }) =>
      `🔐 Signed in to <b>${p.username}</b> from <code>${p.ip}</code>`,
    backupOps: { create: "creation", upload: "upload", restore: "restore" },
    backupFailed: (p: {
      name: string;
      backup: string;
      op: string;
      error: string;
    }) =>
      `💾 <b>${p.name}</b>: backup ${p.op} failed for <b>${p.backup}</b>\n<code>${p.error}</code>`,
    storageUnreachable: (p: { name: string; error: string }) =>
      `☁️ Storage <b>${p.name}</b> is unreachable\n<code>${p.error}</code>`,
    locked: (p: { ip: string; minutes: number }) =>
      `⛔ Too many failed sign-in attempts from <code>${p.ip}</code>. Attempts are blocked for ${p.minutes} min`,
    updateAvailable: (p: { version: string; current: string }) =>
      `🆕 Kubek <b>${p.version}</b> is out, you have ${p.current}`,
    contentUpdates: {
      plugins: (p: { name: string; count: number; list: string }) =>
        `🔄 <b>${p.name}</b>: plugin updates available (${p.count})\n${p.list}`,
      mods: (p: { name: string; count: number; list: string }) =>
        `🔄 <b>${p.name}</b>: mod updates available (${p.count})\n${p.list}`,
      more: (p: { names: string; rest: number }) =>
        `${p.names} and ${p.rest} more`,
    },
  },
  statusValues: {
    running: "🟢 Running",
    stopped: "🔴 Stopped",
    starting: "🟡 Starting",
    stopping: "🟠 Stopping",
    crashed: "💥 Crashed",
    error: "❌ Error",
    unknown: "⚪ Unknown",
  },
  taskNotify: {
    done: "completed",
    failed: "failed",
    cancelled: "cancelled",
    title: (p: { emoji: string; type: string; status: string }) =>
      `${p.emoji} Task "${p.type}" ${p.status}`,
    labels: {
      server: "🖥️ Server",
      plugin: "🧩 Plugin",
      duration: "⏱️ Duration",
      finishedAt: "🕒 Finished",
    },
    units: { ms: "ms", sec: "s", min: "m", hour: "h" },
  },
  assistant: {
    unavailable: "🤖 The AI assistant is turned off in the panel settings.",
    busy: "⏳ The assistant is still answering. Wait for it or press stop.",
    pending: "☝️ Confirm or cancel the action above first.",
    newChat: "🆕 New chat started. Just write what you need.",
    stopped: "⏹ Stopped",
    stepLimit: "⚠️ Step limit reached, send a message to continue.",
    failed: (p: { error: string }) => `❌ ${p.error}`,
    stop: "⏹ Stop",
    toolsTitle: "🛠 Actions",
    confirmTitle: "✋ <b>Needs your confirmation</b>",
    onServer: (p: { name: string }) => `On <b>${p.name}</b>`,
    approve: "✅ Run",
    deny: "✖️ Cancel",
    approved: "✅ Confirmed",
    denied: "✖️ Cancelled",
    alreadyDecided: "This action was already decided",
    planTitle: "📋 <b>Plan, needs your approval</b>",
    approvePlan: "✅ Run the plan",
    declinePlan: "✖️ Decline",
    planApproved: "✅ Plan approved",
    planDeclined: "✖️ Plan declined",
    questionTitle: "❓ <b>The assistant asks</b>",
    questionHint: "Reply with a message",
    questionHintOptions: "Pick an option or reply with a message",
    skipQuestion: "⏭ Skip",
    questionSkipped: "⏭ Skipped",
    answered: (p: { answer: string }) => `💬 Answer: ${p.answer}`,
    newFile: "new file",
    unset: "not set",
    fileTooLarge: (p: { name: string }) => `❌ ${p.name}: the file is too large`,
    fileUnsupported: (p: { name: string }) =>
      `❌ ${p.name}: only images and text files like configs and logs can be attached`,
    tools: {
      list_servers: "List servers",
      get_server: "Server details",
      list_server_types: "Server types",
      list_versions: "Version list",
      create_server: "Create server",
      get_task: "Task status",
      update_server_settings: "Server settings",
      get_metrics: "Resource usage",
      power: "Start, stop or restart",
      read_console: "Read console",
      search_logs: "Search logs",
      get_diagnostics: "Diagnostics",
      send_command: "Console command",
      list_files: "List files",
      read_file: "Read file",
      write_file: "Change file",
      get_properties: "Read server.properties",
      set_properties: "Change server.properties",
      list_content: "Installed plugins and mods",
      search_modrinth: "Search Modrinth",
      install_content: "Install from Modrinth",
      list_backups: "List backups",
      create_backup: "Create backup",
      list_scheduled_tasks: "Scheduled tasks",
      create_scheduled_task: "Schedule a task",
      list_players: "Players",
      manage_player: "Manage player",
      web_search: "Web search",
      update_plan: "Plan",
      ask_user: "Question",
      read_url: "Read page",
    },
  },
};
