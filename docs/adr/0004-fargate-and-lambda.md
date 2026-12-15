# 4. Fargate for the server, Lambda for emails

Accepted, December 2026

## Context

Sockets stay open for hours, so the server has to run all the time. Emails come in bursts, can fail and can wait.

## Decision

- The server runs on ECS Fargate behind a load balancer, with one image for the server and for migrations.
- Emails go to SQS, and a Lambda function sends them with SES.
- CloudFront is the only public entrance. The load balancer is private.

## Consequences

There are no machines to look after, and a slow mail service never slows down a chat. The load balancer costs about the same as a small server even when nobody visits. For a hobby project one small machine with Docker Compose would be cheaper, but it would stop during updates and could not grow. Kubernetes would add work without solving a problem this app has.
