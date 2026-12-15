variable "name" { type = string }
variable "vpc_id" { type = string }
variable "lb_subnet_ids" { type = list(string) }
variable "task_subnet_ids" { type = list(string) }
variable "assign_public_ip" { type = bool }

variable "container_port" { type = number }

variable "health_check_path" {
  description = "Should only tell whether the process works. A database outage must not make ECS replace every task."
  type        = string
  default     = "/healthz"
}

variable "cpu" {
  type    = number
  default = 256
}

variable "memory" {
  type    = number
  default = 512
}

variable "min_tasks" { type = number }
variable "max_tasks" { type = number }

variable "use_spot" {
  description = "Run the tasks above the first one on Fargate Spot, which is about 70% cheaper but can be stopped with two minutes notice. Their chats reconnect to another task."
  type        = bool
  default     = true
}

variable "sticky_sessions" {
  description = "Send a client to the same task each time. Socket.IO needs this while it uses long polling."
  type        = bool
}

variable "environment" {
  type    = map(string)
  default = {}
}

variable "secret_keys" {
  description = "Names of the keys in the secret that become environment variables."
  type        = set(string)
}

variable "other_secrets" {
  description = "Environment variables that each come from a secret of their own: name = ARN."
  type        = map(string)
  default     = {}
}

variable "task_policy_json" {
  description = "What the application itself may do in AWS."
  type        = string
}

variable "log_retention_days" {
  type    = number
  default = 14
}
