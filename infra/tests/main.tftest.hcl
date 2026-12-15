# Checks the plan without an AWS account: terraform test

mock_provider "aws" {
  mock_data "aws_availability_zones" {
    defaults = { names = ["ap-south-1a", "ap-south-1b", "ap-south-1c"] }
  }
  mock_data "aws_iam_policy_document" {
    defaults = { json = "{\"Version\":\"2012-10-17\",\"Statement\":[]}" }
  }
  mock_data "aws_caller_identity" {
    defaults = { account_id = "123456789012" }
  }
  mock_data "aws_region" {
    defaults = { region = "ap-south-1" }
  }
}

variables {
  alert_email = "alerts@example.com"
  from_email  = "support@example.com"
}

run "default_setup" {
  command = plan

  assert {
    condition     = output.nat_ip == null
    error_message = "There should be no NAT gateway by default, it costs money all the time."
  }
  assert {
    condition     = length(module.redis) == 1
    error_message = "More than one task can run by default, so Redis is needed."
  }
}

run "cheapest_setup" {
  command = plan

  variables {
    max_tasks    = 1
    enable_redis = false
  }

  assert {
    condition     = length(module.redis) == 0
    error_message = "A single task should work without Redis."
  }
}

run "several_tasks_need_redis" {
  command = plan

  variables {
    max_tasks    = 2
    enable_redis = false
  }

  expect_failures = [var.max_tasks]
}

run "server_is_private" {
  command = plan

  module {
    source = "./modules/service"
  }

  variables {
    name             = "test"
    vpc_id           = "vpc-1"
    lb_subnet_ids    = ["subnet-1", "subnet-2"]
    task_subnet_ids  = ["subnet-3", "subnet-4"]
    assign_public_ip = true
    container_port   = 3000
    min_tasks        = 1
    max_tasks        = 4
    sticky_sessions  = true
    secret_keys      = ["JWT_SECRET"]
    task_policy_json = "{}"
  }

  assert {
    condition     = aws_lb.this.internal
    error_message = "The load balancer must not have a public address."
  }
  assert {
    condition     = aws_vpc_security_group_ingress_rule.lb_from_cloudfront.cidr_ipv4 == null
    error_message = "Only CloudFront may reach the load balancer."
  }
  assert {
    condition     = aws_vpc_security_group_ingress_rule.tasks_from_lb.cidr_ipv4 == null
    error_message = "Only the load balancer may reach the tasks."
  }
  assert {
    condition     = aws_lb_target_group.this.stickiness[0].enabled
    error_message = "Long polling needs every request of a client on the same task."
  }
  assert {
    condition     = aws_lb_target_group.this.health_check[0].path == "/healthz"
    error_message = "A database outage must not make ECS replace the tasks."
  }
  assert {
    condition     = aws_ecs_service.this.deployment_circuit_breaker[0].rollback
    error_message = "A broken version must be rolled back."
  }
}

run "redis_is_private" {
  command = plan

  module {
    source = "./modules/redis"
  }

  variables {
    name                     = "test"
    vpc_id                   = "vpc-1"
    subnet_ids               = ["subnet-1", "subnet-2"]
    client_security_group_id = "sg-1"
  }

  assert {
    condition     = aws_vpc_security_group_ingress_rule.from_tasks.cidr_ipv4 == null && aws_vpc_security_group_ingress_rule.from_tasks.referenced_security_group_id == "sg-1"
    error_message = "Only the tasks may reach Redis."
  }
  assert {
    condition     = aws_elasticache_replication_group.this.transit_encryption_enabled
    error_message = "Chat messages must be encrypted on their way."
  }
}

run "chats_and_files_stay_private" {
  command = plan

  module {
    source = "./modules/web"
  }

  variables {
    name        = "test"
    lb_arn      = "arn:aws:elasticloadbalancing:ap-south-1:123456789012:loadbalancer/app/test/1"
    lb_dns_name = "internal-test.ap-south-1.elb.amazonaws.com"
    api_paths   = ["/api/*", "/socket.io/*"]
  }

  assert {
    condition = alltrue([
      for behavior in aws_cloudfront_distribution.this.ordered_cache_behavior :
      behavior.cache_policy_id == data.aws_cloudfront_cache_policy.disabled.id if behavior.target_origin_id == "api"
    ])
    error_message = "CloudFront must not cache the API."
  }
  assert {
    condition     = [for behavior in aws_cloudfront_distribution.this.ordered_cache_behavior : behavior.path_pattern if behavior.target_origin_id == "api"] == ["/api/*", "/socket.io/*"]
    error_message = "The API and the sockets have to reach the server."
  }
  assert {
    condition     = [for behavior in aws_cloudfront_distribution.this.ordered_cache_behavior : behavior.path_pattern if behavior.target_origin_id == "web"] == ["/widget"]
    error_message = "Only the chat bubble may have other rules than the rest of the app."
  }
  assert {
    condition     = alltrue([for block in aws_s3_bucket_public_access_block.this : block.block_public_policy && block.restrict_public_buckets])
    error_message = "The buckets must stay private."
  }
  assert {
    condition     = toset([for origin in aws_cloudfront_distribution.this.origin : origin.origin_id]) == toset(["web", "api"])
    error_message = "Files from chats must not be reachable through CloudFront."
  }
}

run "plans_are_checked_daily" {
  command = plan

  module {
    source = "./modules/plan-check"
  }

  variables {
    name       = "test"
    source_dir = "../server/lambda/plan-check"
    app_url    = "https://chat.example.com"
  }

  assert {
    condition     = aws_scheduler_schedule.this.schedule_expression == "cron(0 9 * * ? *)" && aws_scheduler_schedule.this.schedule_expression_timezone == "Asia/Kolkata"
    error_message = "The check should run every morning in India."
  }
  assert {
    condition     = length(aws_lambda_function.this.vpc_config) == 0
    error_message = "Inside the VPC the Lambda could not reach the public address of the app."
  }
}

run "own_domain" {
  command = plan

  variables {
    domain_name    = "chat.example.com"
    hosted_zone_id = "Z123"
  }

  assert {
    condition     = output.url == "https://chat.example.com"
    error_message = "The app should use the domain."
  }
}

run "domain_needs_a_zone" {
  command = plan

  variables {
    domain_name = "chat.example.com"
  }

  expect_failures = [var.hosted_zone_id]
}
