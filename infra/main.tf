locals {
  name = "${var.project}-${var.environment}"
  tags = { Project = var.project, Environment = var.environment, ManagedBy = "terraform" }
}

module "network" {
  source             = "./modules/network"
  name               = local.name
  enable_nat_gateway = var.enable_nat_gateway
}

module "server" {
  source           = "./modules/service"
  name             = local.name
  vpc_id           = module.network.vpc_id
  lb_subnet_ids    = module.network.private_subnet_ids
  task_subnet_ids  = module.network.task_subnet_ids
  assign_public_ip = module.network.tasks_need_public_ip

  container_port  = 3000
  min_tasks       = var.min_tasks
  max_tasks       = var.max_tasks
  sticky_sessions = true

  environment = merge(
    {
      NODE_ENV         = "production"
      PORT             = "3000"
      TRUST_PROXY_HOPS = "2" # CloudFront and the load balancer
      APP_URL          = module.web.url
      AWS_REGION       = var.region
      EMAIL_QUEUE_URL  = module.email.queue_url
      UPLOADS_BUCKET   = module.web.uploads_bucket
    },
    var.enable_redis ? { REDIS_URL = module.redis[0].url } : {},
  )

  secret_keys = [
    "MONGO_URI", "JWT_SECRET",
    "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET",
    "X_CLIENT_ID", "X_CLIENT_SECRET",
  ]

  other_secrets = { JOBS_SECRET = module.plan_check.secret_arn }

  task_policy_json = data.aws_iam_policy_document.server.json
}

data "aws_iam_policy_document" "server" {
  statement {
    sid       = "QueueEmails"
    actions   = ["sqs:SendMessage"]
    resources = [module.email.queue_arn]
  }
  # The signed links can do what the server can do, and nothing more
  statement {
    sid       = "ChatFiles"
    actions   = ["s3:GetObject", "s3:PutObject"]
    resources = ["${module.web.uploads_bucket_arn}/conversations/*"]
  }
  # Without this S3 answers "forbidden" instead of "not found"
  statement {
    sid       = "SeeMissingFiles"
    actions   = ["s3:ListBucket"]
    resources = [module.web.uploads_bucket_arn]
  }
}

module "redis" {
  count                    = var.enable_redis ? 1 : 0
  source                   = "./modules/redis"
  name                     = local.name
  vpc_id                   = module.network.vpc_id
  subnet_ids               = module.network.private_subnet_ids
  client_security_group_id = module.server.tasks_security_group_id
}

module "web" {
  source         = "./modules/web"
  name           = local.name
  lb_arn         = module.server.lb_arn
  lb_dns_name    = module.server.lb_dns_name
  api_paths      = ["/api/*", "/socket.io/*"]
  domain_name    = var.domain_name
  hosted_zone_id = var.hosted_zone_id
}

module "email" {
  source          = "./modules/email"
  name            = local.name
  source_dir      = "${path.root}/../server/lambda/email-sender"
  from_email      = var.from_email
  create_identity = var.create_email_identity
}

module "plan_check" {
  source     = "./modules/plan-check"
  name       = local.name
  source_dir = "${path.root}/../server/lambda/plan-check"
  app_url    = module.web.url
}

module "monitoring" {
  source                   = "./modules/monitoring"
  name                     = local.name
  alert_email              = var.alert_email
  monthly_budget_usd       = var.monthly_budget_usd
  lb_arn_suffix            = module.server.lb_arn_suffix
  target_group_arn_suffix  = module.server.target_group_arn_suffix
  cluster_name             = module.server.cluster_name
  service_name             = module.server.service_name
  dead_letter_queue_name   = module.email.dead_letter_queue_name
  plan_check_function_name = module.plan_check.function_name
}

module "github_deploy" {
  source                               = "./modules/github-deploy"
  name                                 = local.name
  repository                           = var.github_repository
  create_oidc_provider                 = var.create_github_oidc_provider
  repository_arn                       = module.server.repository_arn
  cluster_arn                          = module.server.cluster_arn
  service_arn                          = module.server.service_arn
  task_definition_arn_without_revision = module.server.task_definition_arn_without_revision
  task_role_arns                       = module.server.role_arns
  web_bucket_arn                       = module.web.web_bucket_arn
  distribution_arn                     = module.web.distribution_arn
  log_group_name                       = module.server.log_group_name
}
