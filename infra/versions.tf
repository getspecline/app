terraform {
  required_version = ">= 1.8.0"

  required_providers {
    hcloud = {
      source  = "hetznercloud/hcloud"
      version = "~> 1.50"
    }
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 5.0"
    }
  }

  # Optional: store state remotely in Cloudflare R2 (S3-compatible).
  # Copy backend.r2.hcl.example to backend.r2.hcl, uncomment this block, and run:
  #   tofu init -backend-config=backend.r2.hcl -migrate-state
  #
  # backend "s3" {
  #   region                      = "auto"
  #   skip_credentials_validation = true
  #   skip_metadata_api_check     = true
  #   skip_region_validation      = true
  #   skip_requesting_account_id  = true
  #   skip_s3_checksum            = true
  #   use_path_style              = true
  # }

  # Optional: OpenTofu native client-side state encryption (recommended for R2).
  # Set TF_VAR_state_passphrase (or use a key provider) and uncomment:
  #
  # encryption {
  #   key_provider "pbkdf2" "state" {
  #     passphrase = var.state_passphrase
  #   }
  #   method "aes_gcm" "state" {
  #     keys = key_provider.pbkdf2.state
  #   }
  #   state {
  #     method   = method.aes_gcm.state
  #     enforced = true
  #   }
  # }
}

provider "hcloud" {
  token = var.hcloud_token
}

provider "cloudflare" {
  api_token = var.cloudflare_api_token
}
