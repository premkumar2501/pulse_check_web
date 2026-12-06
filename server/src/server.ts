import "dotenv/config";
import { connectDB } from "./config/connectDB";
import { app } from "./app";
import { env } from "./config/env.js";
import { detectMongoPercentileSupport } from "./services/stats.service.js";

const port = process.env.PORT || 3000;

async function startServer(): Promise<void> {
  await connectDB(env.DATABASE_URL);
  await detectMongoPercentileSupport();
  app.listen(port, () => {
    console.log(`Server listening on port ${port}`);
  });
}

void startServer().catch((error: unknown) => {
  console.error(
    "API server startup failed:",
    error instanceof Error ? error.message : "Unknown error",
  );
  process.exitCode = 1;
});