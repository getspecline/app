import { mcp } from "@better-auth/mcp";
import { linkProvenInvites } from "@specline/core";
import { type Database, Db } from "@specline/core/db";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { jwt } from "better-auth/plugins";
import * as Effect from "effect/Effect";
import * as authSchema from "@specline/core/auth-schema";

export interface AuthSettings {
  /** The public origin, e.g. http://localhost:1337. Issuer, cookies and the MCP resource derive from it. */
  baseURL: string;
  secret: string;
  /** Link invites to accounts whose email is not verified. Local only: email-and-password proves nothing. */
  trustUnverifiedEmails: boolean;
}

/**
 * Better Auth for people (sessions) and agents (OAuth for MCP clients). Built per request, because
 * on Workers the database connection cannot outlive the request.
 *
 * Locally people sign in with email and password; Google replaces that when specline is deployed.
 * Anyone can create an account. A new account becomes the person behind the invites for its email
 * only when that email is proven (see `trustUnverifiedEmails`).
 */
export const makeAuth = (db: Database, settings: AuthSettings) =>
  betterAuth({
    baseURL: settings.baseURL,
    secret: settings.secret,
    database: drizzleAdapter(db, { provider: "pg", schema: authSchema }),
    emailAndPassword: { enabled: true, autoSignIn: true },
    // The MCP plugin issues tokens itself; the JWT plugin's own token endpoint must stay off.
    disabledPaths: ["/token"],
    plugins: [
      jwt(),
      mcp({
        loginPage: "/login",
        consentPage: "/consent",
        resource: `${settings.baseURL}/mcp`,
        // Claude Code and most MCP clients register themselves.
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
      }),
    ],
    databaseHooks: {
      user: {
        create: {
          after: async (user) => {
            await Effect.runPromise(Effect.provideService(linkProvenInvites(user, settings), Db, db));
          },
        },
      },
    },
  });

export type Auth = ReturnType<typeof makeAuth>;
