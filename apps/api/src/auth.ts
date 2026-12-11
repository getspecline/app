import { mcp } from "@better-auth/mcp";
import { linkProvenInvites } from "@specline/core";
import { type Database, Db } from "@specline/core/db";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { jwt } from "better-auth/plugins";
import { eq } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as authSchema from "@specline/core/auth-schema";
import type { Mail, Mailer } from "./mailer.ts";

export interface AuthSettings {
  /** The public origin, e.g. http://localhost:1337. Issuer, cookies and the MCP resource derive from it. */
  baseURL: string;
  secret: string;
  /** Link invites to accounts whose email is not verified. Local only: email-and-password proves nothing. */
  trustUnverifiedEmails: boolean;
  /** Google sign-in, on when its OAuth client is set. */
  google: { clientId: string; clientSecret: string } | null;
}

/**
 * Better Auth for people (sessions) and agents (OAuth for MCP clients). Built once per server, over
 * the server's shared database.
 *
 * People sign in with email and password, or with Google when its client is set. Google proves the
 * email, so a Google account links its invites at once. Google is linked to an existing account with
 * the same email only when that account's email is verified (Better Auth's default), so an account
 * someone signed up for with another person's address cannot be taken over through it.
 * Anyone can create an account and sign in straight away. A new account becomes the person behind
 * the invites for its email only when that email is proven: once they follow the link mailed at
 * sign-up while signed in to that account, or reset its password (or at once, see `trustUnverifiedEmails`).
 */
export const makeAuth = (db: Database, settings: AuthSettings, mailer: Mailer) => {
  const linkInvites = (user: { id: string; email: string; emailVerified: boolean }) =>
    Effect.runPromise(Effect.provideService(linkProvenInvites(user, settings), Db, db));
  /**
   * Sent without waiting: a slow SMTP server does not hold up the request, and the answer comes as
   * fast whether or not the account exists.
   */
  const sendLater = (mail: Mail) => void mailer.send(mail).catch((error: Error) => console.error("email failed:", error.message));
  // Set once Better Auth is built below; the hooks that use it run only on requests, after that.
  let sessionUserId = async (_headers: Headers): Promise<string | undefined> => undefined;

  const auth = betterAuth({
    baseURL: settings.baseURL,
    secret: settings.secret,
    database: drizzleAdapter(db, { provider: "pg", schema: authSchema }),
    emailAndPassword: {
      enabled: true,
      autoSignIn: true,
      // The link opens /reset-password in the web app, which asks for the new password.
      sendResetPassword: async ({ user, url }) =>
        sendLater({
          to: user.email,
          subject: "Reset your specline password",
          text: `Someone asked to reset the password for your specline account. Choose a new one here:\n\n${url}\n\nThe link works for an hour. If it was not you, ignore this email; your password stays the same.`,
        }),
      // Whoever knew the old password is signed out everywhere.
      revokeSessionsOnPasswordReset: true,
      /**
       * Only the inbox's owner can follow the reset link, so it proves the address: verify it and link
       * its invites. This gives an address someone signed up with first back to its owner.
       */
      onPasswordReset: async ({ user }) => {
        await db.update(authSchema.user).set({ emailVerified: true }).where(eq(authSchema.user.id, user.id));
        await linkInvites({ ...user, emailVerified: true });
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      sendVerificationEmail: async ({ user, url }, request) => {
        const mail = {
          to: user.email,
          subject: "Confirm your email for specline",
          text: `Confirm your email address for specline:\n\n${url}\n\nConfirming lets you join the workspaces you are invited to. If you did not create a specline account, ignore this email.`,
        };
        // Asked for again by the person: wait, so they hear if it failed.
        if (request && new URL(request.url).pathname.endsWith("/send-verification-email")) return mailer.send(mail);
        sendLater(mail);
      },
      /**
       * Anyone can sign up with someone else's address, and the link verifies whichever account holds
       * it. So it counts only for the account's own session: otherwise a squatter's account would be
       * verified by the owner's click. Anyone else is sent to sign in, then back to the link.
       */
      beforeEmailVerification: async (user, request) => {
        if (request && (await sessionUserId(request.headers)) === user.id) return;
        const { pathname, search } = new URL(request?.url ?? "/", settings.baseURL);
        throw new APIError(
          "FOUND",
          { message: "Sign in to confirm your email." },
          { location: `/login?${new URLSearchParams({ verify: "1", next: pathname + search })}` },
        );
      },
      afterEmailVerification: (user) => linkInvites(user).then(() => undefined),
    },
    socialProviders: settings.google ? { google: settings.google } : {},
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
            await linkInvites(user);
          },
        },
      },
    },
  });
  sessionUserId = async (headers) => (await auth.api.getSession({ headers }))?.user.id;
  return auth;
};

export type Auth = ReturnType<typeof makeAuth>;
