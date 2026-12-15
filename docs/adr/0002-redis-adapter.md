# 2. Redis connects the servers

Accepted, December 2026

## Context

Customer and agent are often connected to different servers, so events have to travel between them. Options were the Socket.IO adapters for Redis and for MongoDB, or a hosted service such as API Gateway WebSockets.

## Decision

Use the Redis adapter with sticky sessions on the load balancer. Rate limits use the same Redis. Nothing that has to survive is stored there. Without `REDIS_URL` the server runs alone, which keeps local development simple.

## Consequences

One small Redis node costs about 10 USD a month. Pub/sub does not keep events, so a client that was away loads the conversation again after it reconnects. The MongoDB adapter would have saved a service, but every event would add load to the database. API Gateway would remove the long-lived servers, but also Socket.IO with its fallback and acknowledgements, and it is hard to run locally.
