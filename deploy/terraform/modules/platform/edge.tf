resource "aws_cloudfront_vpc_origin" "proxy" {
  vpc_origin_endpoint_config {
    name                   = local.name
    arn                    = aws_lb.main.arn
    http_port              = 80
    https_port             = 443
    origin_protocol_policy = "http-only"
    origin_ssl_protocols {
      items    = ["TLSv1.2"]
      quantity = 1
    }
  }
}
resource "aws_cloudfront_origin_request_policy" "proxy" {
  name = "${local.name}-forward"
  cookies_config { cookie_behavior = "all" }
  query_strings_config { query_string_behavior = "all" }
  headers_config {
    header_behavior = "allViewerAndWhitelistCloudFront"
    headers { items = ["CloudFront-Viewer-Address"] }
  }
}
data "aws_cloudfront_cache_policy" "disabled" { name = "Managed-CachingDisabled" }
# The upstream owns CSP and framing; the edge only enforces transport and MIME sniffing.
resource "aws_cloudfront_response_headers_policy" "proxy" {
  name = "${local.name}-proxy-security"
  security_headers_config {
    content_type_options { override = true }
    strict_transport_security {
      access_control_max_age_sec = 31536000
      override                   = true
      include_subdomains         = true
    }
  }
}
resource "aws_cloudfront_distribution" "proxy" {
  enabled         = true
  is_ipv6_enabled = true
  comment         = "${local.name} data plane"
  origin {
    domain_name = aws_lb.main.dns_name
    origin_id   = "proxy"
    vpc_origin_config { vpc_origin_id = aws_cloudfront_vpc_origin.proxy.id }
  }
  default_cache_behavior {
    target_origin_id           = "proxy"
    viewer_protocol_policy     = "redirect-to-https"
    allowed_methods            = ["DELETE", "GET", "HEAD", "OPTIONS", "PATCH", "POST", "PUT"]
    cached_methods             = ["GET", "HEAD"]
    cache_policy_id            = data.aws_cloudfront_cache_policy.disabled.id
    origin_request_policy_id   = aws_cloudfront_origin_request_policy.proxy.id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.proxy.id
  }
  restrictions {
    geo_restriction { restriction_type = "none" }
  }
  viewer_certificate { cloudfront_default_certificate = true }
}
resource "aws_s3_bucket" "ui" { bucket = "${local.name}-ui-${data.aws_caller_identity.current.account_id}" }
resource "aws_s3_bucket_public_access_block" "ui" {
  bucket                  = aws_s3_bucket.ui.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}
resource "aws_s3_bucket_server_side_encryption_configuration" "ui" {
  bucket = aws_s3_bucket.ui.id
  rule {
    apply_server_side_encryption_by_default { sse_algorithm = "AES256" }
  }
}
resource "aws_cloudfront_origin_access_control" "ui" {
  name                              = "${local.name}-ui"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}
resource "aws_cloudfront_response_headers_policy" "ui" {
  name = "${local.name}-security"
  security_headers_config {
    content_type_options { override = true }
    frame_options {
      frame_option = "DENY"
      override     = true
    }
    referrer_policy {
      referrer_policy = "no-referrer"
      override        = true
    }
    strict_transport_security {
      access_control_max_age_sec = 31536000
      override                   = true
      include_subdomains         = true
    }
    content_security_policy {
      content_security_policy = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self' https://*.execute-api.${var.region}.amazonaws.com https://*.auth.${var.region}.amazoncognito.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
      override                = true
    }
  }
}
resource "aws_cloudfront_distribution" "ui" {
  enabled             = true
  is_ipv6_enabled     = true
  default_root_object = "index.html"
  origin {
    domain_name              = aws_s3_bucket.ui.bucket_regional_domain_name
    origin_id                = "ui"
    origin_access_control_id = aws_cloudfront_origin_access_control.ui.id
  }
  default_cache_behavior {
    target_origin_id           = "ui"
    viewer_protocol_policy     = "redirect-to-https"
    allowed_methods            = ["GET", "HEAD", "OPTIONS"]
    cached_methods             = ["GET", "HEAD"]
    cache_policy_id            = data.aws_cloudfront_cache_policy.disabled.id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.ui.id
    compress                   = true
  }
  custom_error_response {
    error_code            = 403
    response_code         = 200
    response_page_path    = "/index.html"
    error_caching_min_ttl = 0
  }
  custom_error_response {
    error_code            = 404
    response_code         = 200
    response_page_path    = "/index.html"
    error_caching_min_ttl = 0
  }
  restrictions {
    geo_restriction { restriction_type = "none" }
  }
  viewer_certificate { cloudfront_default_certificate = true }
}
resource "aws_s3_bucket_policy" "ui" {
  bucket = aws_s3_bucket.ui.id
  policy = jsonencode({ Version = "2012-10-17", Statement = [
    { Effect = "Allow", Principal = { Service = "cloudfront.amazonaws.com" }, Action = "s3:GetObject", Resource = "${aws_s3_bucket.ui.arn}/*", Condition = { StringEquals = { "AWS:SourceArn" = aws_cloudfront_distribution.ui.arn } } },
    { Effect = "Deny", Principal = "*", Action = "s3:*", Resource = [aws_s3_bucket.ui.arn, "${aws_s3_bucket.ui.arn}/*"], Condition = { Bool = { "aws:SecureTransport" = "false" } } }
  ] })
}
output "ui_bucket" { value = aws_s3_bucket.ui.id }
output "proxy_url" { value = "https://${aws_cloudfront_distribution.proxy.domain_name}" }
output "mcp_config" {
  value = {
    EDGE_ADMIN_URL         = aws_apigatewayv2_api.admin.api_endpoint
    EDGE_COGNITO_CLIENT_ID = aws_cognito_user_pool_client.mcp.id
  }
}
output "frontend_config" {
  value = {
    VITE_API_MODE             = "http"
    VITE_AUTH_MODE            = "cognito"
    VITE_API_BASE_URL         = aws_apigatewayv2_api.admin.api_endpoint
    VITE_COGNITO_DOMAIN       = "https://${aws_cognito_user_pool_domain.admin.domain}.auth.${var.region}.amazoncognito.com"
    VITE_COGNITO_CLIENT_ID    = aws_cognito_user_pool_client.admin.id
    VITE_COGNITO_REDIRECT_URI = "https://${aws_cloudfront_distribution.ui.domain_name}/auth/callback"
    VITE_COGNITO_LOGOUT_URI   = "https://${aws_cloudfront_distribution.ui.domain_name}/login"
  }
}

# Build the UI from Terraform's public outputs before planning these objects.
resource "aws_s3_object" "ui" {
  for_each      = fileset("${path.root}/../../web/admin-ui/dist", "**")
  bucket        = aws_s3_bucket.ui.id
  key           = each.value
  source        = "${path.root}/../../web/admin-ui/dist/${each.value}"
  source_hash   = filemd5("${path.root}/../../web/admin-ui/dist/${each.value}")
  content_type  = lookup({ html = "text/html", js = "application/javascript", css = "text/css", svg = "image/svg+xml", json = "application/json", png = "image/png", ico = "image/x-icon" }, regex("[^.]+$", each.value), "application/octet-stream")
  cache_control = startswith(each.value, "assets/") ? "public,max-age=31536000,immutable" : "no-cache"
}
