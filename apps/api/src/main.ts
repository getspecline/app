import { fileURLToPath } from "node:url";
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as Layer from "effect/Layer";
import * as Runtime from "effect/Runtime";
import { ConfigProblems, readConfig } from "./config.ts";
import { logMailer, smtpMailer } from "./mailer.ts";
import { serverLayer } from "./server.ts";

// Defaults fit a checkout, from src/main.ts and dist/main.mjs alike; the image sets WEB_DIR and
// MIGRATIONS_DIR. Not core's MIGRATIONS: bundled, its import.meta.url is this file's.
const defaults = {
  webDir: fileURLToPath(new URL("../../web/dist", import.meta.url)),
  migrationsDir: fileURLToPath(new URL("../../../packages/core/migrations", import.meta.url)),
};

try {
  const config = readConfig(process.env, defaults);
  console.log(`specline ${process.env.SPECLINE_VERSION ?? "dev"} starting on :${config.port}, serving ${config.auth.baseURL}`);
  if (!config.mail) {
    const missing = process.env.MAIL_FROM ? "MAIL_FROM is set but SMTP_URL is not" : "SMTP is not set up (SMTP_URL)";
    console.warn(`${missing}: verification and password-reset links go to this log instead of email.`);
  }
  const mailer = config.mail ? smtpMailer(config.mail.url, config.mail.from) : logMailer();
  // Interrupted on SIGTERM/SIGINT: the server drains, then the pool closes. That is a clean stop, so
  // exit 0 rather than the default 130 for an interruption.
  const teardown: Runtime.Teardown = (exit, onExit) => Runtime.defaultTeardown(exit, (code) => onExit(code === 130 ? 0 : code));
  NodeRuntime.runMain(Layer.launch(serverLayer(config, mailer)), { teardown });
} catch (error) {
  if (!(error instanceof ConfigProblems)) throw error;
  console.error(error.message);
  process.exit(1);
}
