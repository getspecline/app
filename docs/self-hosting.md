# Self-hosting specline

specline is one Docker image, `ghcr.io/marekhoryna/specline`, plus Postgres. On start it migrates its database, then serves the web app, the API and the MCP endpoint on one port.

## Requirements

A machine with Docker and Docker Compose. 1 GB of RAM is enough.

## Install

```bash
mkdir specline && cd specline
curl -fsSLO https://raw.githubusercontent.com/marekhoryna/specline/main/deploy/docker-compose.yml
curl -fsSL https://raw.githubusercontent.com/marekhoryna/specline/main/deploy/.env.example -o .env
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

## Updating

Back up first (below), then:

```bash
docker compose pull && docker compose up -d
```

Migrations run on start. Images are tagged `:X.Y.Z`, `:X.Y`, `:X` and `:latest`; the compose file pins `:1`, which takes every update short of a major. Skipping versions is fine. Read the [release notes](https://github.com/marekhoryna/specline/releases) before moving to a new major.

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

Restore the backup taken before the update, set the previous version in `.env` (for example `SPECLINE_IMAGE=ghcr.io/marekhoryna/specline:1.2.3`) and `docker compose up -d`. An older version refuses to start on a database a newer version has migrated, and says so.

## Configuration

| Variable | |
|---|---|
| `BASE_URL` | Public address people open, e.g. `https://specs.example.com`. Required. |
| `BETTER_AUTH_SECRET` | Signs sessions; at least 32 characters. Required. Changing it signs everyone out. |
| `DATABASE_URL` | Postgres connection string. The compose file points it at its own `postgres` service unless `.env` sets it. |
| `PORT` | Port the server listens on inside the container. Default `3000`. With compose, change `SPECLINE_PORT` instead. |
| `DEMO_SIGN_IN` | `true` adds one-click sign-in as a demo member. Demo installs only. |
| `SPECLINE_PORT` | Compose only: the host port specline is published on. Default `3000`. |
| `SPECLINE_IMAGE` | Compose only: the image to run. Default `ghcr.io/marekhoryna/specline:1`. |

### External Postgres

Set `DATABASE_URL` in `.env`, then remove the `postgres` service, the `depends_on` under `specline` and the `volumes` section from `docker-compose.yml`. `POSTGRES_PASSWORD` is then unused. `DATABASE_URL` must be a direct connection, not one through a transaction-mode pooler such as PgBouncer or Neon's `-pooler` host: migrations hold a session advisory lock, which such poolers break.

## Releasing

For maintainers. Pushing a `vX.Y.Z` tag builds, smoke-tests and publishes the image for amd64 and arm64. Then create the release notes:

```bash
gh release create vX.Y.Z --generate-notes
```

- The first published release must be `v1.0.0` or later: the compose file pulls `:1`, and a `0.x` gets no `:X` tag. A pre-release such as `v1.0.0-rc.1` gets only its own tag, never `:X`, `:X.Y` or `:latest`.
- After the first publish, make the package public once: GitHub → the `specline` package → Package settings → Change visibility. Until then pulls need a login.
