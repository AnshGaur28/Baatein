# EventBridge -> Lambda -> server, once a day. The server emails the owners
# of websites whose plan ends. The Lambda cannot reach the database, it only knows one secret.

variable "name" { type = string }
variable "source_dir" { type = string }
variable "app_url" { type = string }

variable "schedule" {
  description = "When to check, in the time zone below."
  type        = string
  default     = "cron(0 9 * * ? *)"
}

variable "time_zone" {
  type    = string
  default = "Asia/Kolkata"
}

# Like the other secret, Terraform creates it empty (see infra/README.md).
resource "aws_secretsmanager_secret" "this" {
  name                    = "${var.name}-jobs"
  recovery_window_in_days = 7
}

data "archive_file" "this" {
  type        = "zip"
  source_dir  = var.source_dir
  excludes    = ["index.test.mjs"]
  output_path = "${path.root}/.terraform/${var.name}-plan-check.zip"
}

resource "aws_cloudwatch_log_group" "this" {
  name              = "/aws/lambda/${var.name}-plan-check"
  retention_in_days = 14
}

# ---- Lambda

data "aws_iam_policy_document" "assume_lambda" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

data "aws_iam_policy_document" "lambda" {
  statement {
    actions   = ["secretsmanager:GetSecretValue"]
    resources = [aws_secretsmanager_secret.this.arn]
  }
  statement {
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.this.arn}:*"]
  }
}

resource "aws_iam_role" "lambda" {
  name               = "${var.name}-plan-check"
  assume_role_policy = data.aws_iam_policy_document.assume_lambda.json
}

resource "aws_iam_role_policy" "lambda" {
  role   = aws_iam_role.lambda.id
  policy = data.aws_iam_policy_document.lambda.json
}

resource "aws_lambda_function" "this" {
  function_name    = "${var.name}-plan-check"
  role             = aws_iam_role.lambda.arn
  runtime          = "nodejs24.x"
  architectures    = ["arm64"]
  handler          = "index.handler"
  filename         = data.archive_file.this.output_path
  source_code_hash = data.archive_file.this.output_base64sha256
  timeout          = 60
  memory_size      = 128

  environment {
    variables = {
      APP_URL   = var.app_url
      SECRET_ID = aws_secretsmanager_secret.this.arn
    }
  }

  depends_on = [aws_cloudwatch_log_group.this, aws_iam_role_policy.lambda]
}

# ---- Schedule

data "aws_caller_identity" "current" {}

data "aws_iam_policy_document" "assume_scheduler" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["scheduler.amazonaws.com"]
    }
    # Schedules of other AWS accounts cannot use this role
    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [data.aws_caller_identity.current.account_id]
    }
  }
}

data "aws_iam_policy_document" "scheduler" {
  statement {
    actions   = ["lambda:InvokeFunction"]
    resources = [aws_lambda_function.this.arn]
  }
}

resource "aws_iam_role" "scheduler" {
  name               = "${var.name}-plan-schedule"
  assume_role_policy = data.aws_iam_policy_document.assume_scheduler.json
}

resource "aws_iam_role_policy" "scheduler" {
  role   = aws_iam_role.scheduler.id
  policy = data.aws_iam_policy_document.scheduler.json
}

resource "aws_scheduler_schedule" "this" {
  name                         = "${var.name}-plan-check"
  schedule_expression          = var.schedule
  schedule_expression_timezone = var.time_zone

  flexible_time_window { mode = "OFF" }

  target {
    arn      = aws_lambda_function.this.arn
    role_arn = aws_iam_role.scheduler.arn
  }
}

output "secret_arn" { value = aws_secretsmanager_secret.this.arn }
output "secret_name" { value = aws_secretsmanager_secret.this.name }
output "function_name" { value = aws_lambda_function.this.function_name }
