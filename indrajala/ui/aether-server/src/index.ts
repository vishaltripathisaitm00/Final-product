import { createAetherApp } from "./app.js";
import { connectDb, closeDb } from "./db.js";
import { env } from "./env.js";
import { logger } from "./logger.js";
import { bootstrapPiper } from "./tts-bootstrap.js";
import { startAutopilot } from "./autopilot.js";
import { syncClusterPanels } from "./store.js";

async function main() {
  await connectDb();

  const app = createAetherApp();

  const server = app.listen(env.port, () => {
    logger.info(`AETHER server listening on http://127.0.0.1:${env.port}`);
  });

  // Detached background bootstrap. Boots the local Piper TTS engine:
  //   • if artefacts already on disk → returns immediately
  //   • online host → downloads binary + 6 voices in parallel
  //   • air-gapped → fast-fails after a 2s probe, voice falls back to Edge
  // The HTTP server is NEVER blocked by this.
  void bootstrapPiper();

  // Autonomous scheduled audits. Read-only — never runs mutations.
  startAutopilot();

  // Cluster → panel sync. Populates the Assets / Observability / Security
  // panels from the live cluster so they aren't empty. Runs once at boot
  // (after a short delay so the backend bridge is warm) and every 5 min.
  setTimeout(() => {
    void syncClusterPanels()
      .then((r) => logger.info({ ...r }, "cluster→panel sync (boot)"))
      .catch((err) => logger.warn({ err: String(err) }, "cluster→panel sync failed"));
  }, 8_000);
  setInterval(() => {
    void syncClusterPanels().catch(() => { /* best-effort */ });
  }, 5 * 60_000).unref();

  // Graceful shutdown — close HTTP server, then exit. Lets in-flight requests
  // drain before the process dies, and ensures OS releases FDs cleanly.
  const shutdown = (signal: string) => {
    logger.info(`Received ${signal} — shutting down gracefully`);
    server.close(async () => {
      await closeDb();
      logger.info("HTTP server closed — bye");
      process.exit(0);
    });
    // Force-exit after 10s if connections are still draining
    setTimeout(() => { process.exit(0); }, 10_000).unref();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT",  () => shutdown("SIGINT"));
}

main().catch((err) => {
  logger.error({ err }, "fatal boot error");
  process.exit(1);
});
