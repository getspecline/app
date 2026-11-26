import { mcp } from "@better-auth/mcp";
import { Db, type Database } from "@specline/core/db";
import { linkUser, memberByEmail } from "@specline/core";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { jwt } from "better-auth/plugins";
import * as Effect from "effect/Effect";
import * as authSchema from "@specline/core/auth-schema";

export interface AuthSettings {
  /** The public origin, e.g. http://localhost:1337. Issuer, cookies and the MCP resource derive from it. */
  baseURL: string;
  secret: string;
}

/**
 * Better Auth for people (sessions) and agents (OAuth for MCP clients). Built per request, because
 * on Workers the database connection cannot outlive the request.
 *
 * Locally people sign in with email and password; Google replaces that when specline is deployed.
 * Only emails already in `members` can create an account.
 */
export const makeAuth = (db: Database, settings: AuthSettings) => {
  const run = <A, E>(effect: Effect.Effect<A, E, Db>) => Effect.runPromise(Effect.provideService(effect, Db, db));

  return betterAuth({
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
          before: async (user) => {
            const invited = await run(Effect.option(memberByEmail(user.email)));
            if (invited._tag === "None") {
              throw new APIError("FORBIDDEN", { message: "You have not been invited to this workspace." });
            }
            return { data: user };
          },
          after: async (user) => {
            const member = await run(memberByEmail(user.email));
            await run(linkUser(member.id, user.id));
          },
        },
      },
    },
  });
};

export type Auth = ReturnType<typeof makeAuth>;
