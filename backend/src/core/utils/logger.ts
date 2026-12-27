import { panelLog, type PanelLogLevel } from "@/core/utils/panel-log";
import { ConsoleLogger, LogLevel } from "@nestjs/common";
import { inspect } from "util";

// debug/verbose only in dev; dist builds (NODE_ENV unset) stay quiet
const DEV = process.env.NODE_ENV === "development";
const LOG_LEVELS: LogLevel[] = DEV
  ? ["error", "warn", "log", "debug", "verbose", "fatal"]
  : ["error", "warn", "log", "fatal"];

export class LoggerAddon extends ConsoleLogger {
  static contextsToIgnore = [
    "InstanceLoader",
    "RoutesResolver",
    "RouterExplorer",
    "NestFactory",
    "WebSocketsController",
    "NestApplication",
  ];

  constructor() {
    super({
      prefix: "Kubek",
      compact: true,
      timestamp: false,
      logLevels: LOG_LEVELS,
    });
  }

  log(_: any, context?: string): void {
    if (!LoggerAddon.contextsToIgnore.includes(context || "")) {
      super.log.apply(this, arguments);
    }
  }

  // Problems also go to the log file, the console is often lost
  warn(message: any, ...rest: string[]): void {
    super.warn(message, ...rest);
    this.keep("warn", message, rest);
  }

  error(message: any, ...rest: string[]): void {
    super.error(message, ...rest);
    this.keep("error", message, rest);
  }

  fatal(message: any, ...rest: string[]): void {
    super.fatal(message, ...rest);
    this.keep("error", message, rest);
  }

  private keep(level: PanelLogLevel, message: unknown, rest: unknown[]): void {
    // Nest passes the context as the last argument
    const context = typeof rest.at(-1) === "string" ? rest.at(-1) : undefined;
    const details = context === undefined ? rest : rest.slice(0, -1);
    const text = [message, ...details]
      .filter((part) => part !== undefined)
      .map((part) => (typeof part === "string" ? part : inspect(part)))
      .join("\n");
    void panelLog.write(
      level,
      context ? `[${context as string}] ${text}` : text,
    );
  }
}
