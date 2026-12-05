# Deploying Specline with OpenTofu + Kamal 2 (Hetzner + Cloudflare)

This guide deploys Specline onto a Hetzner VPS with Cloudflare DNS using three cleanly separated layers:

1. **OpenTofu (`infra/`)** — provisions the Hetzner VPS, firewall (`22`/`80`/`443`), SSH key, optional Postgres volume, and Cloudflare `A`/`AAAA` DNS records.
2. **`cloud-init` (`infra/cloud-init.yaml.tftpl`)** — hardens SSH (key-only, `deploy` user), enables `unattended-upgrades` and `fail2ban`, and installs Docker on first boot.
3. **Kamal 2 (`deploy/kamal/`)** — deploys Specline with zero downtime, automatic Let's Encrypt HTTPS via `kamal-proxy`, and a private `postgres:18` accessory on the internal Docker network.

## Prerequisites

- Local tools: `tofu` (OpenTofu `>= 1.8`) and `kamal` (Kamal 2, via Ruby/Homebrew or Docker).
- Accounts & tokens:
  - **Hetzner Cloud** API token (Read & Write).
  - **Cloudflare** API token (`Zone:DNS:Edit`) and your domain's **Zone ID**.
  - **GitHub** Personal Access Token (`write:packages`, `read:packages`) for GHCR.

## 1. Provision the VPS & DNS (OpenTofu)

```bash
cd infra
cp terraform.tfvars.example terraform.tfvars
# Edit terraform.tfvars with your domain, zone ID, and SSH public key.
```

Export your API tokens (keeps secrets out of `terraform.tfvars`):

```bash
export TF_VAR_hcloud_token="..."
export TF_VAR_cloudflare_api_token="..."
```

*(Optional, recommended for teams/CI)* Enable encrypted remote state in Cloudflare R2:
1. Copy `infra/backend.r2.hcl.example` to `infra/backend.r2.hcl` and fill in your R2 bucket/account/keys.
2. Uncomment the `backend "s3"` (and optional `encryption`) block in `infra/versions.tf`.
3. Initialize with `tofu init -backend-config=backend.r2.hcl`.

Provision:

```bash
tofu init
tofu plan
tofu apply
```

Wait ~1–2 minutes for `cloud-init` to finish installing Docker, then verify:

```bash
ssh deploy@$(tofu output -raw server_ipv4) "cloud-init status --wait && docker --version"
```

## 2. Deploy Specline (Kamal 2)

```bash
cd deploy/kamal
cp .kamal/secrets.example .kamal/secrets
```

Export the target host/domain from OpenTofu and your secrets:

```bash
export SPECLINE_HOST=$(tofu -chdir=../../infra output -raw server_ipv4)
export SPECLINE_DOMAIN=$(tofu -chdir=../../infra output -raw app_domain)
export KAMAL_REGISTRY_PASSWORD="ghp_..."
export BETTER_AUTH_SECRET="$(openssl rand -base64 32)"
export POSTGRES_PASSWORD="$(openssl rand -hex 24)"
# Optional email (omit or leave empty to log verification/reset links instead):
# export SMTP_URL="smtps://user:password@smtp.example.com"
# export MAIL_FROM="specline <specs@example.com>"
```

*(If using a Hetzner `cax*` ARM server, also set `export SPECLINE_ARCH=arm64`.)*

Run the initial setup (boots `kamal-proxy`, starts private `postgres:18`, builds & pushes Specline, runs migrations, obtains TLS cert, and switches traffic once `/healthz` is green):

```bash
kamal setup
```

Subsequent deploys are zero-downtime:

```bash
kamal deploy
```

## 3. Backups & Operations

- **Logs:** `kamal app logs -f`
- **Postgres dump:**
  ```bash
  ssh deploy@$SPECLINE_HOST "docker exec specline-postgres pg_dump -U specline specline" > specline-$(date +%F).sql
  ```
- **Hetzner backups:** Enabled by default (`enable_backups = true` in `infra/variables.tf`).

## 4. Adding `web` and `admin` later

Because `kamal-proxy` routes by hostname on ports `80`/`443`, adding more apps on the same VPS requires no extra proxy setup:

1. Add the subdomains in `infra/terraform.tfvars`:
   ```hcl
   extra_subdomains = ["@", "admin"]
   ```
   and run `tofu apply` to create their Cloudflare `A`/`AAAA` records.
2. Add a Kamal config for each app (e.g. `deploy/kamal-web/` and `deploy/kamal-admin/`) pointing to the same `SPECLINE_HOST` with its own `service:` name and `proxy.host:` (`example.com` / `admin.example.com`). Each app automatically gets its own Let's Encrypt certificate and shares the private `kamal` Docker network with `specline-postgres`.
