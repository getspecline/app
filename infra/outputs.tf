output "server_ipv4" {
  description = "Public IPv4 address of the Specline VPS (set SPECLINE_HOST to this)."
  value       = hcloud_server.specline.ipv4_address
}

output "server_ipv6" {
  description = "Public IPv6 address of the Specline VPS."
  value       = hcloud_server.specline.ipv6_address
}

output "app_domain" {
  description = "Public hostname for Specline (set SPECLINE_DOMAIN to this)."
  value       = local.app_fqdn
}

output "ssh_command" {
  description = "SSH command for the deploy user."
  value       = "ssh deploy@${hcloud_server.specline.ipv4_address}"
}

output "postgres_volume_linux_device" {
  description = "Attached Hetzner Volume device path, if postgres_volume_size_gb > 0."
  value       = var.postgres_volume_size_gb > 0 ? hcloud_volume.postgres[0].linux_device : null
}
