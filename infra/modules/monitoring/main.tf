variable "name" { type = string }
variable "alert_email" { type = string }
variable "monthly_budget_usd" { type = number }
variable "lb_arn_suffix" { type = string }
variable "target_group_arn_suffix" { type = string }
variable "cluster_name" { type = string }
variable "service_name" { type = string }
variable "dead_letter_queue_name" { type = string }
variable "plan_check_function_name" { type = string }

resource "aws_sns_topic" "alerts" {
  name = "${var.name}-alerts"
}

resource "aws_sns_topic_subscription" "email" {
  topic_arn = aws_sns_topic.alerts.arn
  protocol  = "email"
  endpoint  = var.alert_email
}

locals {
  load_balancer = { LoadBalancer = var.lb_arn_suffix }
  target_group  = { LoadBalancer = var.lb_arn_suffix, TargetGroup = var.target_group_arn_suffix }
  ecs_service   = { ClusterName = var.cluster_name, ServiceName = var.service_name }

  alarms = {
    server-errors = {
      description = "The API answered more than 10 requests with an error in 5 minutes"
      namespace   = "AWS/ApplicationELB", metric = "HTTPCode_Target_5XX_Count", dimensions = local.target_group
      statistic   = "Sum", threshold = 10, period = 300, periods = 1
    }
    no-healthy-tasks = {
      description = "The load balancer could not reach any task"
      namespace   = "AWS/ApplicationELB", metric = "HTTPCode_ELB_5XX_Count", dimensions = local.load_balancer
      statistic   = "Sum", threshold = 5, period = 300, periods = 1
    }
    slow-answers = {
      description = "1 in 20 requests took longer than 2 seconds"
      namespace   = "AWS/ApplicationELB", metric = "TargetResponseTime", dimensions = local.target_group
      statistic   = "p95", threshold = 2, period = 300, periods = 3
    }
    high-cpu = {
      description = "CPU stays above 85%, so autoscaling has reached its limit"
      namespace   = "AWS/ECS", metric = "CPUUtilization", dimensions = local.ecs_service
      statistic   = "Average", threshold = 85, period = 300, periods = 3
    }
    failed-emails = {
      description = "Emails failed three times and are in the dead letter queue"
      namespace   = "AWS/SQS", metric = "ApproximateNumberOfMessagesVisible", dimensions = { QueueName = var.dead_letter_queue_name }
      statistic   = "Maximum", threshold = 0, period = 300, periods = 1
    }
    failed-plan-check = {
      description = "The daily plan check failed, so the owner of a website may not hear that a plan ends"
      namespace   = "AWS/Lambda", metric = "Errors", dimensions = { FunctionName = var.plan_check_function_name }
      statistic   = "Sum", threshold = 0, period = 300, periods = 1
    }
  }
}

resource "aws_cloudwatch_metric_alarm" "this" {
  for_each = local.alarms

  alarm_name          = "${var.name}-${each.key}"
  alarm_description   = each.value.description
  namespace           = each.value.namespace
  metric_name         = each.value.metric
  dimensions          = each.value.dimensions
  statistic           = startswith(each.value.statistic, "p") ? null : each.value.statistic
  extended_statistic  = startswith(each.value.statistic, "p") ? each.value.statistic : null
  comparison_operator = "GreaterThanThreshold"
  threshold           = each.value.threshold
  period              = each.value.period
  evaluation_periods  = each.value.periods
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alerts.arn]
  ok_actions          = [aws_sns_topic.alerts.arn]
}

# Covers the whole AWS account, because tags need a day before costs can be split
resource "aws_budgets_budget" "monthly" {
  name         = "${var.name}-monthly"
  budget_type  = "COST"
  limit_amount = tostring(var.monthly_budget_usd)
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  dynamic "notification" {
    for_each = { ACTUAL = 80, FORECASTED = 100 }
    content {
      comparison_operator        = "GREATER_THAN"
      notification_type          = notification.key
      threshold                  = notification.value
      threshold_type             = "PERCENTAGE"
      subscriber_email_addresses = [var.alert_email]
    }
  }
}
