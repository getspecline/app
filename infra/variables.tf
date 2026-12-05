variable "hcloud_token" {
  description = "Hetzner Cloud API token (Read & Write)."
  type        = string
  sensitive   = true
}

variable "cloudflare_api_token" {
  description = "Cloudflare API token with Zone:DNS:Edit permission for the target zone."
  type        = string
  sensitive   = true
}

variable "cloudflare_zone_id" {
  description = "Cloudflare Zone ID for your domain."
  type        = string
}

variable "domain" {
  description = "Root domain managed in Cloudflare (e.g. specline.dev)."
  type        = string
}

variable "app_subdomain" {
  description = "Subdomain for the Specline app (e.g. 'app' -> app.specline.dev). Use '@' for apex."
  type        = string
  default     = "app"
}

variable "extra_subdomains" {
  description = "Additional subdomains (or '@' for apex) pointing to the same VPS, e.g. ['@', 'admin'] for marketing web and admin."
  type        = list(string)
  default     = []
}

variable "cloudflare_proxied" {
  description = "Proxy DNS through Cloudflare. Keep false so Kamal's built-in Let's Encrypt TLS works directly."
  type        = bool
  default     = false
}

variable "ssh_public_key" {
  description = "SSH public key installed for the deploy user."
  type        = string
}

variable "ssh_allowed_cidrs" {
  description = "CIDR ranges allowed to reach SSH (port 22). Restrict to your IP or VPN if desired."
  type        = list(string)
  default     = ["0.0.0.0/0", "::/0"]
}

variable "server_name" {
  description = "Hetzner VPS hostname."
  type        = string
  default     = "specline-prod"
}

variable "server_type" {
  description = "Hetzner server type. cpx21 (3 vCPU, 4 GB RAM, x86) or cax11 (2 vCPU, 4 GB RAM, arm64)."
  type        = string
  default     = "cpx21"
}

variable "server_location" {
  description = "Hetzner datacenter location (fsn1, nbg1, hel1, ash, hil)."
  type        = string
  default     = "fsn1"
}

variable "server_image" {
  description = "Base OS image for the VPS."
  type        = string
  default     = "ubuntu-24.04"
}

variable "enable_backups" {
  description = "Enable Hetzner automated daily server backups (+20% server cost)."
  type        = bool
  default     = true
}

variable "postgres_volume_size_gb" {
  description = "Optional dedicated Hetzner Volume size in GB for Postgres data. Set to 0 to use local server disk."
  type        = number
  default     = 0
}
