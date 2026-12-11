import type { AuthSettings } from "./auth.ts";
import { trustUnverifiedEmails } from "./origins.ts";

export interface ServerConfig {
  port: number;
  databaseUrl: string;
  /** The built web app, served with a fallback to index.html. */
  webDir: string;
  migrationsDir: string;
  /** One-click sign-in as a demo member. Local and demo installs only. */
  demoSignIn: boolean;
  /** SMTP for verification and password-reset emails. Without it, emails go to the log. */
  mail: { url: string; from: string } | null;
  auth: AuthSettings;
}

/** Settings the server cannot start with, all of them at once. */
export class ConfigProblems extends Error {
  constructor(readonly problems: string[]) {
    super(`specline cannot start:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  }
}

const isHttpUrl = (value: string) => {
  try {
    const { protocol } = new URL(value);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
};

const isSmtpUrl = (value: string) => {
  try {
    const { protocol } = new URL(value);
    return protocol === "smtp:" || protocol === "smtps:";
  } catch {
    return false;
  }
};

const flag = (value: string | undefined) => value === "true" || value === "1";

/** Reads the server's settings from the environment. Every problem is reported at once. */
export const readConfig = (env: Record<string, string | undefined>, defaults: { webDir: string; migrationsDir: string }): ServerConfig => {
  const problems: string[] = [];
  const databaseUrl = env.DATABASE_URL ?? "";
  if (!databaseUrl) problems.push("DATABASE_URL is required.");
  // Under portless (`pnpm dev:named`) the address it serves wins over BASE_URL.
  const baseURL = env.PORTLESS_URL || env.BASE_URL || "";
  if (!baseURL) problems.push("BASE_URL is required, e.g. https://specs.example.com.");
  else if (!isHttpUrl(baseURL)) problems.push("BASE_URL must be an http(s) URL, e.g. https://specs.example.com.");
  const secret = env.BETTER_AUTH_SECRET ?? "";
  if (secret.length < 32) problems.push("BETTER_AUTH_SECRET must be at least 32 characters. Generate one with: openssl rand -base64 32");
  // Strict digits: Number() would also accept "", " 80", "1e3" and "0x50".
  const port = env.PORT === undefined ? 3000 : /^\d+$/.test(env.PORT) ? Number(env.PORT) : NaN;
  if (!(port >= 1 && port <= 65535)) problems.push("PORT must be a port number.");
  const smtpUrl = env.SMTP_URL ?? "";
  const mailFrom = env.MAIL_FROM ?? "";
  if (smtpUrl && !isSmtpUrl(smtpUrl)) problems.push("SMTP_URL must be an smtp:// or smtps:// URL, e.g. smtps://user:password@smtp.example.com.");
  // No default sender: most providers refuse an address they have not verified.
  if (smtpUrl && !mailFrom) problems.push("MAIL_FROM is required with SMTP_URL, e.g. specline <specs@example.com>.");
  const googleClientId = env.GOOGLE_CLIENT_ID ?? "";
  const googleClientSecret = env.GOOGLE_CLIENT_SECRET ?? "";
  if (!googleClientId !== !googleClientSecret) problems.push("GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET go together: set both for Google sign-in, or neither.");
  if (problems.length) throw new ConfigProblems(problems);
  return {
    port,
    databaseUrl,
    webDir: env.WEB_DIR || defaults.webDir,
    migrationsDir: env.MIGRATIONS_DIR || defaults.migrationsDir,
    demoSignIn: flag(env.DEMO_SIGN_IN),
    mail: smtpUrl ? { url: smtpUrl, from: mailFrom } : null,
    auth: {
      baseURL,
      secret,
      trustUnverifiedEmails: trustUnverifiedEmails(flag(env.TRUST_UNVERIFIED_EMAILS), baseURL),
      google: googleClientId ? { clientId: googleClientId, clientSecret: googleClientSecret } : null,
    },
  };
};
