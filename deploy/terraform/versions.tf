terraform {
  required_version = ">= 1.10"
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 6.0" }
  }
  backend "s3" {}
}
provider "aws" {
  region = var.region
  default_tags { tags = { Project = "edge-proxy", Environment = var.environment, ManagedBy = "terraform" } }
}
variable "region" { type = string }
variable "environment" {
  type    = string
  default = "dev"
  validation {
    condition     = contains(["dev", "prod"], var.environment)
    error_message = "Use dev or prod."
  }
}
variable "image_tag" { type = string }
variable "admin_zip" { type = string }
variable "proxy_image" { type = string }
variable "mock_image" { type = string }
variable "upstream_url" {
  type    = string
  default = "http://127.0.0.1:8081"
}
# Mock upstream behaviour; only for load and resilience tests.
variable "mock_latency_ms" {
  type    = number
  default = 120
}
variable "mock_tail_latency_ms" {
  type    = number
  default = 800
}
variable "mock_error_percent" {
  type    = number
  default = 0
  validation {
    condition     = var.mock_error_percent >= 0 && var.mock_error_percent <= 100
    error_message = "Use a percentage between 0 and 100."
  }
}
module "platform" {
  source       = "./modules/platform"
  region       = var.region
  environment  = var.environment
  image_tag    = var.image_tag
  admin_zip    = var.admin_zip
  proxy_image  = var.proxy_image
  mock_image   = var.mock_image
  upstream_url = var.upstream_url

  mock_latency_ms      = var.mock_latency_ms
  mock_tail_latency_ms = var.mock_tail_latency_ms
  mock_error_percent   = var.mock_error_percent
}
output "frontend_config" { value = module.platform.frontend_config }
output "ui_bucket" { value = module.platform.ui_bucket }
output "proxy_url" { value = module.platform.proxy_url }
output "mcp_config" { value = module.platform.mcp_config }
