import "dotenv/config";
import mongoose from "mongoose";
import { connectDB } from "./config/connectDB";
import { platformRedis } from "./config/redis.js";
import { app } from "./app";
import { env } from "./config/env.js";
import { detectMongoPercentileSupport } from "./services/stats.service.js";
import { checkQueue, checkQueueRedisConnection } from "./queues/check.queue.js";
import { maintenanceQueue, maintenanceQueueRedisConnection } from "./queues/maintenance.queue.js";
import { notificationQueue, notificationQueueRedisConnection } from "./queues/notification.queue.js";
import { rollupQueue, rollupQueueRedisConnection } from "./queues/rollup.queue.js";
import { sslQueue, sslQueueRedisConnection } from "./queues/ssl.queue.js";

const port = env.PORT;
const apiQueues = [checkQueue, maintenanceQueue, notificationQueue, rollupQueue, sslQueue];
const apiRedisConnections = [checkQueueRedisConnection, maintenanceQueueRedisConnection, notificationQueueRedisConnection, rollupQueueRedisConnection, sslQueueRedisConnection, platformRedis];
let stopping = false;

async function startServer(): Promise<void> {
  await connectDB(env.DATABASE_URL);
  await detectMongoPercentileSupport();
  const server = app.listen(port, () => {
    console.log(`Server listening on port ${port}`);
  });

  const shutdown = (signal: NodeJS.Signals): void => {
    if (stopping) return;
    stopping = true;
    console.info(`API shutdown started (${signal}).`);
    const forceTimer = setTimeout(() => {
      console.error("API shutdown timed out.");
      process.exit(1);
    }, 10_000);
    forceTimer.unref();
    server.close(() => {
      void (async () => {
        const results = await Promise.allSettled(apiQueues.map((queue) => queue.close()));
        const queueFailed = results.some((result) => result.status === "rejected");
        for (const connection of apiRedisConnections) connection.disconnect();
        await mongoose.disconnect();
        clearTimeout(forceTimer);
        process.exitCode = queueFailed ? 1 : 0;
        console.info("API shutdown complete.");
      })().catch((error: unknown) => {
        console.error("API shutdown failed:", error instanceof Error ? error.message : "Unknown error");
        process.exitCode = 1;
      });
    });
  };

  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

void startServer().catch((error: unknown) => {
  console.error(
    "API server startup failed:",
    error instanceof Error ? error.message : "Unknown error",
  );
  process.exitCode = 1;
});
