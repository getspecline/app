# Self-hosting specline

specline is one Docker image, `ghcr.io/getspecline/app`, plus Postgres. On start it migrates its database, then serves the web app, the API and the MCP endpoint on one port.

## Requirements

A machine with Docker and Docker Compose. The optional local Knowledge model shares memory with the API. Allow headroom for several hundred MB during indexing, in addition to Postgres and normal API traffic. For small hosts, set `SPECLINE_E5_DIR: ""` on the application service to use PostgreSQL full-text search only. See [Knowledge search](plans/context-search.md).

## Install

```bash
mkdir specline && cd specline
curl -fsSLO https://raw.githubusercontent.com/getspecline/app/main/deploy/docker-compose.yml
curl -fsSL https://raw.githubusercontent.com/getspecline/app/main/deploy/.env.example -o .env
```

Fill in `.env`: `BASE_URL`, `BETTER_AUTH_SECRET` (`openssl rand -base64 32`) and `POSTGRES_PASSWORD` (`openssl rand -hex 24`). Then:

```bash
docker compose up -d
```

specline now listens on `127.0.0.1:3000`, this machine only. Put HTTPS in front of it before anyone signs in.

## HTTPS

A reverse proxy is required: it supplies HTTPS, which sign-in cookies need when `BASE_URL` is https, and the client IP that sign-in rate limiting keys on. With [Caddy](https://caddyserver.com) on the same machine, which gets the certificate itself:

```
specs.example.com {
  reverse_proxy localhost:3000
}
```

`BASE_URL` must be that address exactly (`https://specs.example.com`): sign-in cookies and agent URLs are built from it.

Then open `BASE_URL` and sign up. Anyone who can reach the address can sign up; sign-up controls come later, so keep it on a private network until then.

To expose the port without a proxy anyway (a trusted network, plain http), change the port line in `docker-compose.yml` to `"0.0.0.0:${SPECLINE_PORT:-3000}:3000"` and set `BASE_URL` to the http address people use. Without a proxy no client IP header reaches specline, so sign-in rate limiting cannot tell people apart and treats them as one.

## Email

specline sends two emails: a link to confirm the address after sign-up, and a link to reset a forgotten password. Set an SMTP server in `.env`:

```
SMTP_URL=smtps://user:password@smtp.example.com
MAIL_FROM=specline <specs@example.com>
```

`MAIL_FROM` must be an address your provider lets you send from. Some providers:

- Postmark: `smtp://<server token>:<server token>@smtp.postmarkapp.com:587`
- Amazon SES: `smtps://<SMTP user>:<SMTP password>@email-smtp.<region>.amazonaws.com:465`, with SMTP credentials made in the SES console
- Gmail: `smtps://you%40gmail.com:<app password>@smtp.gmail.com:465`, with an [app password](https://myaccount.google.com/apppasswords) written without its spaces. Gmail limits how much you can send a day.

Characters such as `@`, `/` or `:` in the user or password must be percent-encoded (`@` is `%40`).

Without `SMTP_URL`, specline says so when it starts and writes each email to its log instead. To let someone in, find their link and pass it on:

```bash
docker compose logs specline | grep -A6 "email not sent"
```

### Inviting people

An admin invites an email in **Settings → Team**. The invited person signs up with that address and follows the link in the confirmation email; they are then in the workspace. Until they confirm, they can sign in and create workspaces of their own, but not join ones they were invited to: anyone can sign up with any address, and the link is the proof it is theirs.

## Google sign-in

Optional: adds **Continue with Google** to the sign-in page, beside email and password.

1. In the [Google Cloud console](https://console.cloud.google.com/auth/clients), set up the Google Auth Platform (app name, support email, audience **External**), then create a client of type **Web application**.
2. Authorized JavaScript origin: your `BASE_URL`, e.g. `https://specs.example.com`. Authorized redirect URI: `BASE_URL` followed by `/api/auth/callback/google`, e.g. `https://specs.example.com/api/auth/callback/google`. Google takes only public domains and plain `localhost`, so a `.local` or `.localhost` name does not work.
3. Put the client's ID and secret in `.env`, then `docker compose up -d`:

```
GOOGLE_CLIENT_ID=1234-abc.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=GOCSPX-...
```

Google proves the email, so someone who signs in with Google joins the workspaces they were invited to straight away. If an account with that email exists already, Google is added to it only once its email is confirmed; until then they sign in with its password, or reset it.

## Image storage

Screenshots in specs are stored in Postgres unless you set a bucket. Any S3-compatible storage works: Cloudflare R2 (its free tier covers 10 GB), AWS S3 or MinIO. Set `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY` in `.env` and restart; new images go to the bucket from then on.

- Keep the bucket private, with no public access or custom domain. specline serves every image itself, to members of its workspace only.
- Give specline a key that can only read and write objects in that one bucket. On R2: an API token with Object Read & Write, limited to the bucket.
- Images already in Postgres stay there and keep working. Images in the bucket need the bucket settings: remove them and those images stop loading.
- Back up the bucket alongside the database; `pg_dump` does not include it.

## Updating

Back up first (below), then:

```bash
docker compose pull && docker compose up -d
```

Migrations run on start. Images are tagged `:X.Y.Z`, `:X.Y`, `:X` and `:latest`; the compose file pins `:1`, which takes every update short of a major. Skipping versions is fine. `:main` and `:sha-<commit>` track unreleased commits on `main` (amd64 only); don't run them for real data. Read the [release notes](https://github.com/getspecline/app/releases) before moving to a new major.

## Backup and restore

```bash
docker compose exec -T postgres pg_dump -U specline specline > specline-$(date +%F).sql
```

To restore into a fresh database. `down -v` deletes the database volume, so check the backup file first:

```bash
docker compose down -v
docker compose up -d --wait postgres
docker compose exec -T postgres psql -U specline specline < specline-YYYY-MM-DD.sql
docker compose up -d
```

## Rolling back

Restore the backup taken before the update, set the previous version in `.env` (for example `SPECLINE_IMAGE=ghcr.io/getspecline/app:1.2.3`) and `docker compose up -d`. An older version refuses to start on a database a newer version has migrated, and says so.

## Configuration

| Variable | |
|---|---|
| `BASE_URL` | Public address people open, e.g. `https://specs.example.com`. Required. |
| `BETTER_AUTH_SECRET` | Signs sessions; at least 32 characters. Required. Changing it signs everyone out. |
| `DATABASE_URL` | Postgres connection string. The compose file points it at its own `postgres` service unless `.env` sets it. |
| `PORT` | Port the server listens on inside the container. Default `3000`. With compose, change `SPECLINE_PORT` instead. |
| `SMTP_URL` | SMTP server for email, `smtp://` or `smtps://`, e.g. `smtps://user:password@smtp.example.com`. Without it, emails go to the log. See [Email](#email). |
| `MAIL_FROM` | Sender of those emails, e.g. `specline <specs@example.com>`. Required with `SMTP_URL`. |
| `GOOGLE_CLIENT_ID` | Google OAuth client ID. With `GOOGLE_CLIENT_SECRET`, turns on Google sign-in. See [Google sign-in](#google-sign-in). |
| `GOOGLE_CLIENT_SECRET` | Google OAuth client secret. Required with `GOOGLE_CLIENT_ID`. |
| `S3_ENDPOINT` | S3-compatible endpoint for image storage, e.g. `https://<account>.r2.cloudflarestorage.com`. With the three below, images go to a bucket instead of Postgres. See [Image storage](#image-storage). |
| `S3_BUCKET` | The bucket's name. Required with `S3_ENDPOINT`. |
| `S3_ACCESS_KEY_ID` | Access key for the bucket. Required with `S3_ENDPOINT`. |
| `S3_SECRET_ACCESS_KEY` | Its secret. Required with `S3_ENDPOINT`. |
| `S3_REGION` | The bucket's region. Default `auto`, which R2 uses. |
| `DEMO_SIGN_IN` | `true` adds one-click sign-in as a demo member. Demo installs only. |
| `SPECLINE_PORT` | Compose only: the host port specline is published on. Default `3000`. |
| `SPECLINE_IMAGE` | Compose only: the image to run. Default `ghcr.io/getspecline/app:1`. |

### External Postgres

Set `DATABASE_URL` in `.env`, then remove the `postgres` service, the `depends_on` under `specline` and the `volumes` section from `docker-compose.yml`. `POSTGRES_PASSWORD` is then unused. `DATABASE_URL` must be a direct connection, not one through a transaction-mode pooler such as PgBouncer or Neon's `-pooler` host: migrations hold a session advisory lock, which such poolers break.

## Releasing

For maintainers. Pushing a `vX.Y.Z` tag builds, smoke-tests and publishes the image for amd64 and arm64. Then create the release notes:

```bash
gh release create vX.Y.Z --generate-notes
```

- The first published release must be `v1.0.0` or later: the compose file pulls `:1`, and a `0.x` gets no `:X` tag. A pre-release such as `v1.0.0-rc.1` gets only its own tag, never `:X`, `:X.Y` or `:latest`.
- After the first publish, make the package public once: GitHub → the `specline` package → Package settings → Change visibility. Until then pulls need a login.
