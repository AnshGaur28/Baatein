# Server -> SQS -> Lambda -> SES. A message that fails three times goes to the
# dead letter queue, where an alarm notices it.

variable "name" { type = string }
variable "source_dir" { type = string }

variable "from_email" {
  description = "Sender address. AWS sends a confirmation link to it."
  type        = string
}

variable "create_identity" {
  type = bool
}

resource "aws_sqs_queue" "dead_letters" {
  name                      = "${var.name}-emails-dlq"
  message_retention_seconds = 14 * 24 * 60 * 60
  sqs_managed_sse_enabled   = true
}

resource "aws_sqs_queue" "this" {
  name                       = "${var.name}-emails"
  visibility_timeout_seconds = 180 # Six times the Lambda timeout, as AWS recommends
  sqs_managed_sse_enabled    = true

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.dead_letters.arn
    maxReceiveCount     = 3
  })
}

resource "aws_sesv2_email_identity" "this" {
  count          = var.create_identity ? 1 : 0
  email_identity = var.from_email
}

data "archive_file" "this" {
  type        = "zip"
  source_dir  = var.source_dir
  excludes    = ["index.test.mjs"]
  output_path = "${path.root}/.terraform/${var.name}-email-sender.zip"
}

resource "aws_cloudwatch_log_group" "this" {
  name              = "/aws/lambda/${var.name}-email-sender"
  retention_in_days = 14
}

data "aws_iam_policy_document" "assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

data "aws_iam_policy_document" "this" {
  statement {
    actions   = ["sqs:ReceiveMessage", "sqs:DeleteMessage", "sqs:GetQueueAttributes"]
    resources = [aws_sqs_queue.this.arn]
  }
  statement {
    actions   = ["ses:SendEmail"]
    resources = ["*"] # In the SES sandbox the recipient's identity is checked as well
    condition {
      test     = "StringEquals"
      variable = "ses:FromAddress"
      values   = [var.from_email]
    }
  }
  statement {
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.this.arn}:*"]
  }
}

resource "aws_iam_role" "this" {
  name               = "${var.name}-email-sender"
  assume_role_policy = data.aws_iam_policy_document.assume.json
}

resource "aws_iam_role_policy" "this" {
  role   = aws_iam_role.this.id
  policy = data.aws_iam_policy_document.this.json
}

resource "aws_lambda_function" "this" {
  function_name    = "${var.name}-email-sender"
  role             = aws_iam_role.this.arn
  runtime          = "nodejs24.x"
  architectures    = ["arm64"]
  handler          = "index.handler"
  filename         = data.archive_file.this.output_path
  source_code_hash = data.archive_file.this.output_base64sha256
  timeout          = 30
  memory_size      = 256

  environment {
    variables = { EMAIL_FROM = var.from_email }
  }

  depends_on = [aws_cloudwatch_log_group.this, aws_iam_role_policy.this]
}

resource "aws_lambda_event_source_mapping" "this" {
  event_source_arn        = aws_sqs_queue.this.arn
  function_name           = aws_lambda_function.this.arn
  batch_size              = 10
  function_response_types = ["ReportBatchItemFailures"]

  scaling_config {
    maximum_concurrency = 2 # SES accepts only a few emails per second at first
  }
}

output "queue_url" { value = aws_sqs_queue.this.url }
output "queue_arn" { value = aws_sqs_queue.this.arn }
output "dead_letter_queue_name" { value = aws_sqs_queue.dead_letters.name }
