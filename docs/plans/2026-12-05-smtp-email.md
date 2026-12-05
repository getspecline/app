# Email over SMTP: verification and password reset

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** A self-hosted specline can send email, so teammates can prove their address and join the workspaces they were invited to, and anyone can reset a forgotten password.

**Why:** invites link only to accounts whose email is proven (`packages/core/src/members.ts`, `emailProven`). Self-hosting had no way to prove one, so a real install was single-user.

**Decisions (from the user):**
- Sign-up sends a verification email. Signing in does **not** wait for it: anyone can sign in and create their own workspace; verifying is needed only to join invited workspaces.
- Password reset by email is included.
- SMTP is optional. Without `SMTP_URL` the server warns at start and writes each email's link to its log, so an admin can still let people in, and local dev works the same way.
- `TRUST_UNVERIFIED_EMAILS` stays localhost-only.

**Tech:** better-auth 1.7.28 `emailVerification` (`sendVerificationEmail`, `sendOnSignUp`, `autoSignInAfterVerification`, `afterEmailVerification`) and `emailAndPassword.sendResetPassword`; options in `@better-auth/core/dist/types/init-options.d.mts`. nodemailer for SMTP (bundled by esbuild; check it bundles cleanly).

---

### Task A: Mailer and config

- `apps/api/src/mailer.ts`: `interface Mailer { send(message: { to: string; subject: string; text: string }): Promise<void> }`. `smtpMailer(url, from)` over nodemailer; `logMailer()` that logs `to`, `subject` and the text (the link) with a one-line note that SMTP is not configured.
- `config.ts`: optional `SMTP_URL` (must parse as `smtp:` or `smtps:` URL, else a problem in the list) and `MAIL_FROM` (required when `SMTP_URL` is set; default `specline <no-reply@<BASE_URL host>>` is acceptable if you prefer, say which). `ServerConfig.mail: { url: string; from: string } | null`.
- `main.ts`/`server.ts`: build the mailer from config (warn once at start when it is the log mailer) and pass it to `appRoutes` via `AppDeps.mailer`.
- Tests: config cases for valid/invalid `SMTP_URL` and missing `MAIL_FROM`.
- Commit: `Send email over SMTP, or log it when SMTP is not set up`

### Task B: Verification links invites

- `makeAuth(db, settings, mailer)`:
  - `emailVerification: { sendOnSignUp: true, autoSignInAfterVerification: true, sendVerificationEmail: ({ user, url }) => mailer.send(...), afterEmailVerification: (user) => linkProvenInvites(...) }`.
  - Keep `requireEmailVerification` off.
  - Plain-text emails, short, saying what the link does and that it can be ignored.
- The `callbackURL` after verifying lands in the app (`/`), signed in.
- `Me` in `packages/contract` gains `emailVerified: boolean`; the `me` handler returns it.
- `apps/api/src/auth.cli.ts` keeps compiling (give it a no-op mailer).
- Tests (`server.test.ts`, with a recording mailer injected through `serverLayer`/`appRoutes`): sign up → one mail with a link → GET the link → `/api/me` says `emailVerified: true`. And the invite path: an admin creates a workspace and invites `bob@…`; Bob signs up (not linked yet, `workspaces: []`); Bob follows the link; Bob's `/api/me` lists the workspace.
- Commit: `Verify email addresses; a verified address joins its invites`

### Task C: Password reset

- `emailAndPassword.sendResetPassword: ({ user, url }) => mailer.send(...)`, redirect to a web page `/reset-password`.
- Web: a "Forgot password?" link on sign-in → `/forgot-password` (email field → `authClient.requestPasswordReset({ email, redirectTo: "/reset-password" })`, then "If an account exists, we sent a link") → `/reset-password?token=…` (new password → `authClient.resetPassword`, then sign in). Reuse `AuthLayout`, `Field`, the existing form styles; no new visual elements. Check the exact client method names in the installed better-auth.
- Test: request reset → mail → POST new password with the token → sign in with it works, old one fails.
- Commit: `Reset a forgotten password by email`

### Task D: Unverified notice

- While `me.emailVerified` is false, one quiet line in the app shell (reuse an existing notice/banner style; check `Layout.tsx`, `primitives.tsx` for one): "Confirm your email: we sent a link to <email>. It lets you join workspaces you're invited to." with a **Resend** action (`authClient.sendVerificationEmail({ email, callbackURL: "/" })`), which then says "Sent".
- Not shown for the demo user (its email is never verified and has no inbox): hide it when the email ends with `@specline.local`, or better, have the server report demo accounts as not needing it — pick the simpler honest option and say which.
- Commit: `Remind unverified people to confirm their email`

### Task E: Docs

- `docs/self-hosting.md`: an **Email** section: `SMTP_URL`, `MAIL_FROM`, examples (Postmark, Amazon SES, Gmail with an app password), what happens without SMTP (links in `docker compose logs specline`), how invites work (sign up with the invited address, confirm it). Add the two vars to `deploy/.env.example` (commented) and the config table.
- Expand/contract and the strict downgrade guard (user decision: keep the guard strict): in the design doc, replace the claim that redeploying the previous image is a rollback; rollback is restoring the backup. Put the contributor rule (migrations are expand-then-contract; dropping or renaming waits a release) where migration authors see it: a short "Changing the database" section in `README.md` next to `db:generate`.
- Commit: `Document email setup and the migration rule`

### Check

`pnpm typecheck && pnpm test && pnpm lint`; `docker build` and the compose smoke test still pass (smoke does not need verification); start `pnpm dev` without SMTP and confirm a sign-up writes the link to the log and following it verifies.
