resource "aws_sns_topic" "alerts" { name = "${local.name}-alerts" }
locals {
  alarms = {
    Errors             = { threshold = 5, statistic = "Sum", unit = "Count" }
    StoreErrors        = { threshold = 1, statistic = "Sum", unit = "Count" }
    ConfigReloadErrors = { threshold = 1, statistic = "Sum", unit = "Count" }
    BlockedIP          = { threshold = 100, statistic = "Sum", unit = "Count" }
    RateLimited        = { threshold = 100, statistic = "Sum", unit = "Count" }
  }
}
resource "aws_cloudwatch_metric_alarm" "main" {
  for_each            = local.alarms
  alarm_name          = "${local.name}-${each.key}"
  alarm_description   = "Runbook: observability/runbooks/operations.md - ${each.key}"
  namespace           = "EdgeProxy"
  metric_name         = each.key
  dimensions          = { Environment = var.environment }
  statistic           = each.value.statistic
  period              = 60
  evaluation_periods  = 1
  threshold           = each.value.threshold
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alerts.arn]
}
resource "aws_cloudwatch_metric_alarm" "latency" {
  alarm_name          = "${local.name}-proxy-p99"
  alarm_description   = "Runbook: observability/runbooks/operations.md - latency"
  namespace           = "EdgeProxy"
  metric_name         = "ProxyDuration"
  dimensions          = { Environment = var.environment }
  extended_statistic  = "p99"
  period              = 60
  evaluation_periods  = 3
  threshold           = 10
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alerts.arn]
}
resource "aws_cloudwatch_metric_alarm" "silence" {
  alarm_name          = "${local.name}-heartbeat-missing"
  alarm_description   = "Runbook: observability/runbooks/operations.md - silence"
  namespace           = "EdgeProxy"
  metric_name         = "ConfigVersion"
  dimensions          = { Environment = var.environment }
  statistic           = "SampleCount"
  period              = 60
  evaluation_periods  = 2
  threshold           = 1
  comparison_operator = "LessThanThreshold"
  treat_missing_data  = "breaching"
  alarm_actions       = [aws_sns_topic.alerts.arn]
}
resource "aws_cloudwatch_dashboard" "main" {
  dashboard_name = local.name
  dashboard_body = jsonencode({ widgets = [for i, names in [["Requests", "Errors", "BlockedIP", "RateLimited"], ["ProxyDuration", "UpstreamDuration", "StoreDuration"], ["ConfigVersion", "ConfigReloadErrors", "StoreErrors", "CircuitOpen"], ["Goroutines", "HeapBytes"]] : { type = "metric", x = (i % 2) * 12, y = floor(i / 2) * 6, width = 12, height = 6, properties = { region = var.region, title = join(" / ", names), period = 60, metrics = [for name in names : ["EdgeProxy", name, "Environment", var.environment]] } }] })
}

resource "aws_cloudwatch_metric_alarm" "unhealthy" {
  alarm_name          = "${local.name}-unhealthy-targets"
  alarm_description   = "Runbook: observability/runbooks/operations.md - tasks not healthy"
  namespace           = "AWS/ApplicationELB"
  metric_name         = "UnHealthyHostCount"
  dimensions          = { LoadBalancer = aws_lb.main.arn_suffix, TargetGroup = aws_lb_target_group.proxy.arn_suffix }
  statistic           = "Maximum"
  period              = 60
  evaluation_periods  = 2
  threshold           = 1
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "breaching"
  alarm_actions       = [aws_sns_topic.alerts.arn]
}
resource "aws_sns_topic_policy" "budget" {
  arn    = aws_sns_topic.alerts.arn
  policy = jsonencode({ Version = "2012-10-17", Statement = [{ Effect = "Allow", Principal = { Service = ["budgets.amazonaws.com", "cloudwatch.amazonaws.com"] }, Action = "sns:Publish", Resource = aws_sns_topic.alerts.arn, Condition = { StringEquals = { "aws:SourceAccount" = data.aws_caller_identity.current.account_id } } }] })
}
resource "aws_budgets_budget" "monthly" {
  name         = "${local.name}-monthly"
  budget_type  = "COST"
  limit_amount = "20"
  limit_unit   = "USD"
  time_unit    = "MONTHLY"
  notification {
    comparison_operator       = "GREATER_THAN"
    threshold                 = 80
    threshold_type            = "PERCENTAGE"
    notification_type         = "ACTUAL"
    subscriber_sns_topic_arns = [aws_sns_topic.alerts.arn]
  }
  depends_on = [aws_sns_topic_policy.budget]
}
