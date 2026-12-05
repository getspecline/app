locals {
  dns_names = toset(distinct(concat([var.app_subdomain], var.extra_subdomains)))
  app_fqdn  = var.app_subdomain == "@" ? var.domain : "${var.app_subdomain}.${var.domain}"
}

resource "hcloud_ssh_key" "deploy" {
  name       = "${var.server_name}-deploy"
  public_key = trimspace(var.ssh_public_key)
}

resource "hcloud_firewall" "web" {
  name = "${var.server_name}-fw"

  rule {
    description = "SSH"
    direction   = "in"
    protocol    = "tcp"
    port        = "22"
    source_ips  = var.ssh_allowed_cidrs
  }

  rule {
    description = "HTTP (Let's Encrypt & HTTPS redirect)"
    direction   = "in"
    protocol    = "tcp"
    port        = "80"
    source_ips  = ["0.0.0.0/0", "::/0"]
  }

  rule {
    description = "HTTPS"
    direction   = "in"
    protocol    = "tcp"
    port        = "443"
    source_ips  = ["0.0.0.0/0", "::/0"]
  }
}

resource "hcloud_server" "specline" {
  name         = var.server_name
  server_type  = var.server_type
  image        = var.server_image
  location     = var.server_location
  backups      = var.enable_backups
  ssh_keys     = [hcloud_ssh_key.deploy.id]
  firewall_ids = [hcloud_firewall.web.id]

  public_net {
    ipv4_enabled = true
    ipv6_enabled = true
  }

  user_data = templatefile("${path.module}/cloud-init.yaml.tftpl", {
    ssh_public_key = trimspace(var.ssh_public_key)
  })

  lifecycle {
    ignore_changes = [user_data, ssh_keys]
  }
}

resource "hcloud_volume" "postgres" {
  count     = var.postgres_volume_size_gb > 0 ? 1 : 0
  name      = "${var.server_name}-pgdata"
  size      = var.postgres_volume_size_gb
  location  = var.server_location
  format    = "ext4"
}

resource "hcloud_volume_attachment" "postgres" {
  count     = var.postgres_volume_size_gb > 0 ? 1 : 0
  volume_id = hcloud_volume.postgres[0].id
  server_id = hcloud_server.specline.id
  automount = true
}

resource "cloudflare_dns_record" "ipv4" {
  for_each = local.dns_names

  zone_id = var.cloudflare_zone_id
  name    = each.value == "@" ? var.domain : "${each.value}.${var.domain}"
  type    = "A"
  content = hcloud_server.specline.ipv4_address
  ttl     = var.cloudflare_proxied ? 1 : 300
  proxied = var.cloudflare_proxied
}

resource "cloudflare_dns_record" "ipv6" {
  for_each = local.dns_names

  zone_id = var.cloudflare_zone_id
  name    = each.value == "@" ? var.domain : "${each.value}.${var.domain}"
  type    = "AAAA"
  content = hcloud_server.specline.ipv6_address
  ttl     = var.cloudflare_proxied ? 1 : 300
  proxied = var.cloudflare_proxied
}
