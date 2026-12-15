# Infrastructure

Terraform for running Baatein on AWS. You create it from your own computer, and GitHub Actions only deploys new versions into it.

## What it creates

| Part | AWS service |
| --- | --- |
| One public address for app, API and sockets | CloudFront |
| The built client | S3, only CloudFront can read it |
| Files from chats | S3, only opens with signed links |
| Server | ECS Fargate, 1 to 4 tasks, behind a private load balancer with sticky sessions |
| Images of the server | ECR, scanned on every push |
| Events between tasks, rate limits | ElastiCache (Valkey, speaks the Redis protocol) |
| Emails | SQS, Lambda, SES, with a dead letter queue |
| Daily check for plans that end | EventBridge Scheduler, Lambda |
| Passwords and keys | Secrets Manager |
| Alarms, budget | CloudWatch, SNS, AWS Budgets |
| Deploying without stored AWS keys | IAM role for GitHub Actions (OIDC) |

The database is MongoDB Atlas, outside of AWS, version 7 or newer. The free tier is enough to start.

## Cost

Expect roughly 45 to 55 USD a month with one task and little traffic. The load balancer is close to half of that and Redis adds about 10. Both cost the same when nobody chats. This is an estimate, so check the [AWS calculator](https://calculator.aws) for your region.

- `max_tasks = 1` with `enable_redis = false` saves the Redis node.
- `min_tasks = 0` pauses the server.
- `terraform destroy` removes everything, once you have emptied the uploads bucket.

## Set it up once

You need Terraform 1.10 or newer, the AWS CLI with a login to your account, and a MongoDB Atlas cluster.

1. Create the bucket for the Terraform state.

   ```bash
   cd infra/bootstrap && terraform init && terraform apply
   ```

2. In `infra`, create `backend.hcl` with the bucket name from step 1:

   ```hcl
   bucket = "baatein-tfstate-<account id>"
   region = "ap-south-1"
   ```

3. Copy `terraform.tfvars.example` to `terraform.tfvars` and fill it in. An AWS account can have the GitHub login provider and each sender address only once. If another project created them already, set `create_github_oidc_provider` or `create_email_identity` to `false`. Then create everything:

   ```bash
   terraform init -backend-config=backend.hcl && terraform apply
   ```

4. Copy `secrets.example.json` to `secrets.json`, fill it in and store it in AWS. Every key has to be there. Leave a value empty to switch that login off. Delete the file afterwards.

   ```bash
   aws secretsmanager put-secret-value --secret-id baatein-prod --secret-string file://secrets.json
   ```

   The daily plan check has a secret of its own, so its Lambda cannot read the others. This stores a random one:

   ```bash
   aws secretsmanager put-secret-value --secret-id baatein-prod-jobs --secret-string "$(openssl rand -hex 32)" --query Name
   ```

5. In GitHub, open Settings, Environments, create `production` and add the values from `terraform output github_variables` as variables. Adding yourself as a required reviewer makes every deployment wait for your approval.
6. Run the **Deploy** workflow in GitHub Actions. Until then the server has no image to start, so its first tasks fail. That is expected.
7. Confirm the two emails from AWS: one for the alarms, one for the sender address.
8. Create the first admin from your computer. Put the Atlas address in `server/.env` as `MONGO_URI` for this one command, and take it out again afterwards.

   ```bash
   cd server && npm run set-admin-password -- you@example.com
   ```

## Afterwards

- **Atlas access list.** Without a NAT gateway the tasks have changing addresses, so Atlas must allow `0.0.0.0/0` and only the password and TLS protect the database. Set `enable_nat_gateway = true` and allow the address from `terraform output nat_ip` to close that.
- **Email.** New accounts can only send to confirmed addresses. Ask for production access in the SES console before customers sign up.
- **Login.** Register `<url>/api/v1/auth/oauth/google/callback` and `<url>/api/v1/auth/oauth/x/callback` with Google and X.
- **Changed a secret or an environment variable?** Run the Deploy workflow again. Running tasks keep the old values.
- **Changed a Lambda?** `terraform apply` publishes it. The Deploy workflow only covers server and client.
- **Second environment.** Use another `environment` value and another state key: `terraform init -reconfigure -backend-config=backend.hcl -backend-config="key=baatein/staging.tfstate"`.

## Check changes without an AWS account

```bash
terraform init -backend=false && terraform validate && terraform test
```
