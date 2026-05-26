import { connectDb, storeMode } from "./db.js";
import { logger } from "./logger.js";
import { ApiKey, EventModel, Healing, OracleQuery, Platform, SessionM } from "./models/index.js";
import { seedEvents, seedHealings, seedKeys, seedOracle, seedPlatforms, seedSessions } from "./store.js";

async function main() {
  await connectDb();
  if (storeMode !== "surreal") {
    logger.warn("No MONGODB_URI — nothing to seed (in-memory store is auto-seeded on boot).");
    process.exit(0);
  }
  await Promise.all([
    Platform.deleteMany({}),
    EventModel.deleteMany({}),
    Healing.deleteMany({}),
    SessionM.deleteMany({}),
    ApiKey.deleteMany({}),
    OracleQuery.deleteMany({}),
  ]);
  await Promise.all([
    Platform.insertMany(seedPlatforms),
    EventModel.insertMany(seedEvents),
    Healing.insertMany(seedHealings),
    SessionM.insertMany(seedSessions),
    ApiKey.insertMany(seedKeys),
    OracleQuery.insertMany(seedOracle),
  ]);
  logger.info("Seed complete.");
  process.exit(0);
}

main().catch((err) => {
  logger.error({ err }, "Seed failed.");
  process.exit(1);
});
