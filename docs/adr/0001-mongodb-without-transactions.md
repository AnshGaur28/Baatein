# 1. Atomic updates instead of transactions

Accepted, December 2026

## Context

Sending a message changes two documents: the message itself and its conversation, which holds the last message and the unread counters. Agents also compete for the same conversation. Transactions would cover both, but they need a replica set everywhere, retries on conflicts and more time for each message.

## Decision

- The message is the truth and is saved first. The conversation is updated afterwards.
- Every change of state is a single `findOneAndUpdate` that also checks the state it expects.
- A unique index on sender and client id stops messages from being stored twice.

## Consequences

Two agents cannot both take a conversation, and a retry is safe. A crash between the two writes can leave a counter that is off by one, which corrects itself when the conversation is opened. If conversations ever carry something like billing, this has to be decided again.
