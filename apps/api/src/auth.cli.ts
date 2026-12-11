// Used only by the Better Auth CLI to generate the auth tables into packages/core/src/db/auth-schema.ts.
import type { Database } from "@specline/core/db";
import { drizzle } from "drizzle-orm/node-postgres";
import { makeAuth } from "./auth.ts";

export const auth = makeAuth(drizzle.mock() as unknown as Database, { baseURL: "http://localhost:1337", secret: "cli-only-secret-cli-only-secret", trustUnverifiedEmails: false, google: null }, { send: async () => {} });
