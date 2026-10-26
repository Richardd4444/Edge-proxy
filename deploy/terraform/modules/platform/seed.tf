locals {
  initial_config = {
    global = {
      ip         = { mode = "off", allow = [], deny = [] }
      rate_limit = { algorithm = "token_bucket", key = "ip", limit = 100, window_seconds = 60, burst = 0, on_store_failure = "fail_closed" }
    }
    paths = []
  }
  initial_version = { version = 1, published_at = "2026-10-25T00:00:00Z", published_by = "terraform-bootstrap", comment = "Initial configuration", kind = "publish", rollback_of = null, active = true, config = local.initial_config }
}
resource "aws_dynamodb_table_item" "initial_version" {
  table_name = aws_dynamodb_table.config.name
  hash_key   = "pk"
  item       = jsonencode({ pk = { S = "version#000000001" }, data = { S = jsonencode(local.initial_version) } })
  lifecycle { ignore_changes = [item] }
}
resource "aws_dynamodb_table_item" "initial_state" {
  table_name = aws_dynamodb_table.config.name
  hash_key   = "pk"
  item       = jsonencode({ pk = { S = "state" }, revision = { N = "1" }, data = { S = jsonencode({ draft = { revision = 1, based_on_version = 1, has_unpublished_changes = false, config = local.initial_config }, active = local.initial_version }) } })
  lifecycle { ignore_changes = [item] }
  depends_on = [aws_dynamodb_table_item.initial_version]
}
