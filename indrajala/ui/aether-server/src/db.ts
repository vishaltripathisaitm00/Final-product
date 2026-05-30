import { Surreal } from "surrealdb";
import { env } from "./env.js";
import { logger } from "./logger.js";

export type StoreMode = "surreal" | "memory";
export let storeMode: StoreMode = "memory";
export const db = new Surreal();

export async function connectDb(): Promise<StoreMode> {
  try {
    const uri = env.mongoUri || "http://127.0.0.1:8000";
    await db.connect(uri, { namespace: "indrajala", database: "main" });
    storeMode = "surreal";
    logger.info({ uri: redact(uri) }, "Connected to SurrealDB");
  } catch (err) {
    logger.error({ err: (err as Error).message }, "SurrealDB connection failed — falling back to in-memory store");
    storeMode = "memory";
  }
  return storeMode;
}

export async function closeDb(): Promise<void> {
  if (storeMode === "surreal") {
    try { await db.close(); } catch { /* best-effort */ }
  }
}

function redact(uri: string): string {
  return uri.replace(/\/\/([^:@/]+):([^@]+)@/, "//$1:***@");
}
