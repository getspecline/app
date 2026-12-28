import type { S3Settings } from "@specline/core";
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
  knowledgeRepos?: Map<string, Map<string, string>>;
  /** SMTP for verification and password-reset emails. Without it, emails go to the log. */
  mail: { url: string; from: string } | null;
  /** A private S3-compatible bucket for file bytes. Without it, they stay in Postgres. */
  storage: S3Settings | null;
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

/** https, or plain http on this machine (MinIO in development). */
const isStorageUrl = (value: string) => {
  try {
    const { protocol, hostname } = new URL(value);
    return protocol === "https:" || (protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(hostname));
  } catch {
    return false;
  }
};

const STORAGE_VARIABLES = ["S3_ENDPOINT", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"] as const;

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
  // A bucket takes all four settings or none; S3_REGION is optional.
  const storageSet = STORAGE_VARIABLES.filter((name) => env[name]);
  if (storageSet.length > 0) {
    for (const name of STORAGE_VARIABLES) if (!env[name]) problems.push(`${name} is required with the other S3_* settings, for file storage in a bucket.`);
    if (env.S3_ENDPOINT && !isStorageUrl(env.S3_ENDPOINT)) problems.push("S3_ENDPOINT must be an https URL, e.g. https://<account>.r2.cloudflarestorage.com.");
  }
  // Legacy Knowledge sources may only have a short repository name.
  const knowledgeRepos = new Map<string, Map<string, string>>();
  for (const item of (env.KNOWLEDGE_GITHUB_REPOS ?? "").split(",").filter(Boolean)) {
    const match = /^([a-f0-9-]+):([\w-]+)\/([\w.-]+)$/i.exec(item.trim());
    if (!match) {
      problems.push("KNOWLEDGE_GITHUB_REPOS expects comma-separated workspace-id:owner/repository entries.");
      continue;
    }
    const [, workspace, owner, name] = match;
    const repos = knowledgeRepos.get(workspace!) ?? new Map<string, string>();
    if (repos.has(name!)) problems.push("Ambiguous Knowledge repository name in a workspace.");
    repos.set(name!, `https://github.com/${owner}/${name}`);
    knowledgeRepos.set(workspace!, repos);
  }
  if (problems.length) throw new ConfigProblems(problems);
  return {
    port,
    databaseUrl,
    webDir: env.WEB_DIR || defaults.webDir,
    migrationsDir: env.MIGRATIONS_DIR || defaults.migrationsDir,
    knowledgeRepos,
    demoSignIn: flag(env.DEMO_SIGN_IN),
    mail: smtpUrl ? { url: smtpUrl, from: mailFrom } : null,
    storage: storageSet.length
      ? {
          endpoint: env.S3_ENDPOINT!,
          bucket: env.S3_BUCKET!,
          accessKeyId: env.S3_ACCESS_KEY_ID!,
          secretAccessKey: env.S3_SECRET_ACCESS_KEY!,
          region: env.S3_REGION || "auto",
        }
      : null,
    auth: {
      baseURL,
      secret,
      trustUnverifiedEmails: trustUnverifiedEmails(flag(env.TRUST_UNVERIFIED_EMAILS), baseURL),
      google: googleClientId ? { clientId: googleClientId, clientSecret: googleClientSecret } : null,
    },
  };
};
