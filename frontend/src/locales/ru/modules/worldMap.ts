export const worldMapTranslations = {
  title: "Карта мира",
  description: "Карта BlueMap из папки сервера, открывается и когда сервер остановлен",
  noServer: "Выберите сервер, чтобы увидеть его карту",
  reload: "Обновить",
  openInTab: "Открыть в новой вкладке",
  failed: "Не получилось",
  unsupported: {
    title: "Это ядро не поддерживает карту",
    description: "BlueMap ставится плагином на Paper и его форки или модом на Fabric и Quilt",
  },
  not_installed: {
    title: "BlueMap не установлен",
    description: "Панель скачает подходящую версию с Modrinth",
    action: "Установить BlueMap",
  },
  needs_start: {
    titleRunning: "Перезапустите сервер",
    descriptionRunning: "BlueMap создаст свои настройки при следующем запуске",
    titleStopped: "Запустите сервер",
    descriptionStopped: "BlueMap создаст свои настройки при первом запуске",
  },
  needs_consent: {
    title: "Нужно разрешение на загрузку",
    description: "BlueMap берёт текстуры из клиента игры и скачает его с серверов Mojang. Разрешая загрузку, вы принимаете EULA Minecraft",
    action: "Разрешить загрузку",
    eula: "Прочитать EULA Minecraft",
  },
  rendering: {
    titleRunning: "BlueMap рисует карту",
    descriptionRunning: "Карта появится сама, первый рендер большого мира занимает несколько минут",
    titleStopped: "Карта ещё не нарисована",
    descriptionStopped: "Запустите сервер, чтобы BlueMap отрисовал мир",
  },
};
