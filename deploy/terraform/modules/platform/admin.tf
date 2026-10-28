resource "aws_cognito_user_pool" "admin" {
  name = "${local.name}-admin"
  admin_create_user_config { allow_admin_create_user_only = true }
  username_attributes      = ["email"]
  auto_verified_attributes = ["email"]
  password_policy {
    minimum_length                   = 14
    require_lowercase                = true
    require_uppercase                = true
    require_numbers                  = true
    require_symbols                  = true
    temporary_password_validity_days = 1
  }
}
resource "aws_cognito_user_group" "admin" {
  for_each     = toset(["edge-admin", "edge-viewer"])
  name         = each.key
  user_pool_id = aws_cognito_user_pool.admin.id
}
resource "aws_cognito_user_pool_client" "admin" {
  name                                 = local.name
  user_pool_id                         = aws_cognito_user_pool.admin.id
  generate_secret                      = false
  allowed_oauth_flows_user_pool_client = true
  allowed_oauth_flows                  = ["code"]
  allowed_oauth_scopes                 = ["openid", "email", "profile"]
  supported_identity_providers         = ["COGNITO"]
  callback_urls                        = ["https://${aws_cloudfront_distribution.ui.domain_name}/auth/callback"]
  logout_urls                          = ["https://${aws_cloudfront_distribution.ui.domain_name}/login"]
  prevent_user_existence_errors        = "ENABLED"
  enable_token_revocation              = true
  access_token_validity                = 1
  id_token_validity                    = 1
}
# Read-only MCP for evaluators: logs in with a viewer's password and refreshes on its own, no browser.
resource "aws_cognito_user_pool_client" "mcp" {
  name                          = "${local.name}-mcp"
  user_pool_id                  = aws_cognito_user_pool.admin.id
  generate_secret               = false
  explicit_auth_flows           = ["ALLOW_USER_PASSWORD_AUTH", "ALLOW_REFRESH_TOKEN_AUTH"]
  prevent_user_existence_errors = "ENABLED"
  enable_token_revocation       = true
  access_token_validity         = 1
  id_token_validity             = 1
  refresh_token_validity        = 30
}
resource "aws_cognito_user_pool_domain" "admin" {
  domain       = "${local.name}-${data.aws_caller_identity.current.account_id}"
  user_pool_id = aws_cognito_user_pool.admin.id
}
resource "aws_iam_role" "admin" {
  name               = "${local.name}-admin"
  assume_role_policy = jsonencode({ Version = "2012-10-17", Statement = [{ Effect = "Allow", Principal = { Service = "lambda.amazonaws.com" }, Action = "sts:AssumeRole" }] })
}
resource "aws_iam_role_policy" "admin" {
  role = aws_iam_role.admin.id
  policy = jsonencode({ Version = "2012-10-17", Statement = [
    { Effect = "Allow", Action = ["dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:Scan", "dynamodb:TransactWriteItems"], Resource = aws_dynamodb_table.config.arn },
    { Effect = "Allow", Action = ["logs:CreateLogStream", "logs:PutLogEvents"], Resource = "${aws_cloudwatch_log_group.admin.arn}:*" }
  ] })
}
resource "aws_cloudwatch_log_group" "admin" {
  name              = "/aws/lambda/${local.name}-admin"
  retention_in_days = 7
}
resource "aws_lambda_function" "admin" {
  function_name    = "${local.name}-admin"
  role             = aws_iam_role.admin.arn
  filename         = var.admin_zip
  source_code_hash = filebase64sha256(var.admin_zip)
  runtime          = "provided.al2023"
  handler          = "bootstrap"
  architectures    = ["arm64"]
  memory_size      = 256
  timeout          = 15
  environment { variables = { CONFIG_TABLE = aws_dynamodb_table.config.name, MCP_CLIENT_ID = aws_cognito_user_pool_client.mcp.id } }
  depends_on = [aws_iam_role_policy.admin, aws_cloudwatch_log_group.admin]
}
resource "aws_apigatewayv2_api" "admin" {
  name          = "${local.name}-admin"
  protocol_type = "HTTP"
  cors_configuration {
    allow_origins = ["https://${aws_cloudfront_distribution.ui.domain_name}"]
    allow_methods = ["GET", "POST", "PUT", "DELETE", "OPTIONS"]
    allow_headers = ["authorization", "content-type", "if-match", "x-request-id"]
  }
}
resource "aws_apigatewayv2_authorizer" "admin" {
  api_id           = aws_apigatewayv2_api.admin.id
  authorizer_type  = "JWT"
  name             = "cognito"
  identity_sources = ["$request.header.Authorization"]
  jwt_configuration {
    audience = [aws_cognito_user_pool_client.admin.id, aws_cognito_user_pool_client.mcp.id]
    issuer   = "https://cognito-idp.${var.region}.amazonaws.com/${aws_cognito_user_pool.admin.id}"
  }
}
resource "aws_apigatewayv2_integration" "admin" {
  api_id                 = aws_apigatewayv2_api.admin.id
  integration_type       = "AWS_PROXY"
  integration_uri        = aws_lambda_function.admin.invoke_arn
  payload_format_version = "2.0"
}
resource "aws_apigatewayv2_route" "admin" {
  api_id               = aws_apigatewayv2_api.admin.id
  route_key            = "$default"
  target               = "integrations/${aws_apigatewayv2_integration.admin.id}"
  authorization_type   = "JWT"
  authorizer_id        = aws_apigatewayv2_authorizer.admin.id
  # openid comes from the UI's PKCE login; password sign-in (MCP client, read-only in the Lambda) only carries the Cognito user scope.
  authorization_scopes = ["openid", "aws.cognito.signin.user.admin"]
}
# $default with an authorizer also captures CORS preflight; this route lets API Gateway answer OPTIONS unauthenticated.
resource "aws_apigatewayv2_route" "preflight" {
  api_id    = aws_apigatewayv2_api.admin.id
  route_key = "OPTIONS /{proxy+}"
  target    = "integrations/${aws_apigatewayv2_integration.admin.id}"
}
resource "aws_apigatewayv2_stage" "admin" {
  api_id      = aws_apigatewayv2_api.admin.id
  name        = "$default"
  auto_deploy = true
  default_route_settings {
    throttling_burst_limit = 20
    throttling_rate_limit  = 10
  }
}
resource "aws_lambda_permission" "api" {
  statement_id  = "AllowAdminAPI"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.admin.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.admin.execution_arn}/*/*"
}
