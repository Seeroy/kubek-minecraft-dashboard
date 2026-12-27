import { BadResponseFilter } from "@/core/middlewares/badResponseFilter";
import { validationPipe } from "@/core/middlewares/validationPipe";
import { resolvePortBeforeNestInit } from "@/core/utils/configEarly";
import { LoggerAddon } from "@/core/utils/logger";
import { panelLog } from "@/core/utils/panel-log";
import { Startup } from "@/core/utils/startup";
import { LOGS_DIR } from "@/modules/panel-journal/panel-journal.service";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { apiReference } from "@scalar/nestjs-api-reference";
import { json, type NextFunction, type Request, type Response } from "express";
import { inspect } from "util";
import { AppModule } from "./app.module";

// Handle all exceptions and rejections (globally)
process.on("unhandledRejection", (reason) => {
  console.error("[Process] Unhandled promise rejection:", reason);
  void panelLog.write("error", `Unhandled rejection: ${inspect(reason)}`);
});
process.on("uncaughtException", (error) => {
  console.error("[Process] Uncaught exception:", error);
  void panelLog.write("error", `Uncaught exception: ${inspect(error)}`);
});

async function bootstrap() {
  Startup.initTerminal();

  // Port must be read before Nest init so listen() can use it
  const port = await resolvePortBeforeNestInit();

  await panelLog.open(LOGS_DIR).catch((error: unknown) => {
    console.warn("[Process] Panel log is off:", error);
  });

  // Run the intro to completion before Nest boots
  await Startup.runIntro();

  const app = await NestFactory.create(AppModule, {
    logger: new LoggerAddon(),
  });

  // SIGTERM and SIGINT stop running servers before exit
  app.enableShutdownHooks();

  app.useGlobalFilters(new BadResponseFilter());
  app.useGlobalPipes(validationPipe);

  // Messages carry images as base64, too big for the default 100 KB body limit
  // Wrapped so Nest does not take it for its own jsonParser and skip the global one
  const largeJson = json({ limit: "16mb" });
  app.use(
    "/api/assistant/conversations",
    (req: Request, res: Response, next: NextFunction) =>
      largeJson(req, res, next),
  );

  if (process.env.NODE_ENV === "development") {
    const docConfig = new DocumentBuilder()
      .setTitle("Kubek - Minecraft Server Management")
      .setVersion("1.0")
      .addBearerAuth(
        {
          type: "http",
          scheme: "bearer",
          bearerFormat: "Secret",
          description: "Enter secret token",
        },
        "access-token",
      )
      .build();

    const document = SwaggerModule.createDocument(app, docConfig, {
      ignoreGlobalPrefix: true,
    });

    SwaggerModule.setup("/api/docs", app, document, {
      jsonDocumentUrl: "/api/docs-json",
      swaggerOptions: { persistAuthorization: true },
    });

    app.use(
      "/api/reference",
      apiReference({
        url: "/api/docs-json",
        theme: "default",
        layout: "modern",
        authentication: {
          preferredSecurityScheme: "httpBearer",
        },
      }),
    );
  }

  app.enableCors();

  await app.listen(port);
  await Startup.serverStarted(port);

  // Check for updates -> background
  void Startup.checkForUpdates();
}

bootstrap();
