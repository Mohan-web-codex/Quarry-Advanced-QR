import { app } from "./app.js";
import { config } from "./config.js";
import { prisma, disconnectDatabase } from "./db.js";
import { logger } from "./logger.js";

const server = app.listen(config.PORT);
void prisma.$connect()
  .then(() => logger.info({ port: config.PORT, storage: config.STORAGE_DRIVER }, "Quarry API started"))
  .catch((error: unknown) => {
    logger.fatal({ error }, "database connection failed during startup");
    server.close(() => process.exit(1));
  });

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, "shutting down");
  server.close(async () => {
    await disconnectDatabase();
    process.exit(0);
  });
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
