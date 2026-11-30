import { mcp } from "@better-auth/mcp";
import { type Database, schema } from "@specline/core/db";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { jwt } from "better-auth/plugins";
import { and, eq, isNull } from "drizzle-orm";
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
  // Invites still decide who can sign up, in any workspace. Removed members are not invites.
  const { members } = schema;
  const activeInvite = (email: string) => and(eq(members.email, email.toLowerCase()), isNull(members.removedAt));
  const isInvited = async (email: string) =>
    (await db.select({ id: members.id }).from(members).where(activeInvite(email)).limit(1)).length > 0;
  const linkInvites = (userId: string, email: string) =>
    db.update(members).set({ userId }).where(and(activeInvite(email), isNull(members.userId)));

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
            if (!(await isInvited(user.email))) {
              throw new APIError("FORBIDDEN", { message: "You have not been invited to this workspace." });
            }
            return { data: user };
          },
          after: async (user) => {
            await linkInvites(user.id, user.email);
          },
        },
      },
    },
  });
};

export type Auth = ReturnType<typeof makeAuth>;
