output "url" {
  value = module.web.url
}

output "secret_name" {
  description = "Put the values of secrets.json here."
  value       = module.server.secret_name
}

output "jobs_secret_name" {
  description = "Put a long random value here, for the daily plan check."
  value       = module.plan_check.secret_name
}

output "nat_ip" {
  description = "Address to allow in MongoDB Atlas, when enable_nat_gateway is on."
  value       = module.network.nat_ip
}

output "github_variables" {
  description = "Add these as variables of the \"production\" environment in GitHub."
  value = {
    AWS_REGION                 = var.region
    AWS_DEPLOY_ROLE_ARN        = module.github_deploy.role_arn
    ECR_REPOSITORY             = module.server.repository_url
    ECS_CLUSTER                = module.server.cluster_name
    ECS_SERVICE                = module.server.service_name
    ECS_TASK_FAMILY            = module.server.task_family
    LOG_GROUP                  = module.server.log_group_name
    WEB_BUCKET                 = module.web.web_bucket
    CLOUDFRONT_DISTRIBUTION_ID = module.web.distribution_id
  }
}
