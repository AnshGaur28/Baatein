variable "region" {
  type    = string
  default = "ap-south-1"
}

variable "project" {
  type    = string
  default = "baatein"
}

variable "environment" {
  type    = string
  default = "prod"

  validation {
    condition     = length("${var.project}-${var.environment}") <= 20
    error_message = "Project and environment together can have at most 20 characters, because AWS limits the length of names."
  }
}

variable "alert_email" {
  description = "Receives alarms and budget warnings."
  type        = string
}

variable "from_email" {
  description = "Sender of the emails. AWS sends a confirmation link to this address."
  type        = string
}

variable "create_email_identity" {
  description = "Set this to false when the sender address is already registered in SES in this region, for example by another project."
  type        = bool
  default     = true
}

variable "github_repository" {
  description = "Repository that may deploy, as owner/name."
  type        = string
  default     = "AnshGaur28/Baatein-AI"
}

variable "create_github_oidc_provider" {
  description = "Set this to false when the AWS account already has the GitHub OIDC provider, for example from another project."
  type        = bool
  default     = true
}

variable "domain_name" {
  description = "Own domain such as chat.example.com. Without it the app gets a free cloudfront.net address."
  type        = string
  default     = null
}

variable "hosted_zone_id" {
  description = "Route 53 zone of the domain."
  type        = string
  default     = null

  validation {
    condition     = (var.hosted_zone_id == null) == (var.domain_name == null)
    error_message = "Set domain_name and hosted_zone_id together."
  }
}

variable "min_tasks" {
  description = "Copies of the server that always run. Use 2 for real traffic, or 0 to pause the app."
  type        = number
  default     = 1
}

variable "max_tasks" {
  type    = number
  default = 4

  validation {
    condition     = var.max_tasks >= max(var.min_tasks, 1)
    error_message = "max_tasks cannot be lower than min_tasks, or than 1."
  }
  validation {
    condition     = var.max_tasks == 1 || var.enable_redis
    error_message = "People on different tasks can only reach each other through Redis. Set enable_redis = true or max_tasks = 1."
  }
}

variable "enable_redis" {
  description = "Connects the tasks with each other. Only a single task can do without."
  type        = bool
  default     = true
}

variable "enable_nat_gateway" {
  description = "Run the tasks in private subnets. Adds about 40 USD a month, and gives a fixed IP address for the MongoDB Atlas access list."
  type        = bool
  default     = false
}

variable "monthly_budget_usd" {
  type    = number
  default = 60
}
