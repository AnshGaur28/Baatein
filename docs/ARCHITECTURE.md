# Architecture

## Overview

```mermaid
flowchart LR
  browser[Browser] -->|app, API, WebSocket| cf[CloudFront]
  browser -->|signed links| files[(S3: files)]
  cf --> web[(S3: built client)]
  cf -->|/api and /socket.io| lb[Private load balancer<br/>sticky sessions]
  lb --> a[Server task]
  lb --> b[Server task]
  a & b --> mongo[(MongoDB Atlas)]
  a <-->|events, rate limits| redis[(Redis)]
  b <--> redis
  a & b --> queue[SQS] --> lambda[Lambda] --> ses[SES]
  queue -->|after 3 attempts| dead[Dead letter queue]
```

Browser and server share one address, so there is no CORS and the login cookie is first-party. Locally Vite or nginx takes the place of CloudFront, files go to the disk and emails to the log.

## Server

`server/src/modules` has one folder per feature. A route checks the input and calls a service, the service holds the rules and talks to the database, and a view decides which fields leave the server.

Services do not know about sockets. They announce what happened on a small in-process event bus (`lib/events.js`), and two listeners react to it: `realtime/broadcast.js` sends socket events, the notification service creates notifications and emails. A failing listener is logged and never breaks the request.

## Data

```mermaid
erDiagram
  COMPANY ||--o{ USER : "has as team and customers"
  COMPANY ||--o{ WEBSITE : has
  COMPANY ||--o{ CONVERSATION : has
  USER ||--o{ SESSION : "is signed in on"
  USER ||--o{ CONVERSATION : "writes as customer"
  USER |o--o{ CONVERSATION : "handles as agent"
  CONVERSATION ||--o{ MESSAGE : contains
  MESSAGE |o--o| FILE : has
  USER ||--o{ NOTIFICATION : receives
  WEBSITE |o--o{ USER : "is visited by"
  WEBSITE |o--o{ CONVERSATION : "is the start of"
```

- A message is a text, a file, a note for the team or an event such as "Asha joined". All of them share one timeline.
- Every person, conversation and website belongs to one company. Services filter by the company of whoever asks, live events go to rooms of that company, and `test/companies.test.js` tries to get at another company with known ids. The company that runs the installation has a fixed id. Its admins add companies and set plans, but cannot read the chats of others.
- An invitation link is shown to the admin only for a new email address. Somebody who already has an account gets it by email only, or the admin could use it to enter that account.
- A conversation carries a copy of its last message and both unread counters, so the inbox needs a single query.
- Lists use cursors instead of page numbers. New messages do not shift the pages, and page 100 is as fast as page 1.
- Sessions, email links, unsent files and old notifications expire through TTL indexes.

A conversation is `open` (in the queue), `assigned` or `resolved`:

```mermaid
stateDiagram-v2
  [*] --> open: customer writes
  open --> assigned: agent answers or takes it
  assigned --> assigned: transfer or take over
  open --> resolved: agent resolves
  assigned --> resolved: agent resolves
  resolved --> open: customer writes again
  resolved --> assigned: agent answers again
```

Every step is one `findOneAndUpdate` that also checks the state the agent saw. When two agents take a conversation at the same moment, the database lets one win and the other gets a clear message.

## Sending a message

```mermaid
sequenceDiagram
  participant A as Sender
  participant S1 as Server 1
  participant DB as MongoDB
  participant R as Redis
  participant S2 as Server 2
  participant B as Receiver
  A->>A: show it, put it in the outbox
  A->>S1: message:send with clientId
  S1->>DB: insert, unique on sender and clientId
  S1->>DB: update last message and counters
  S1-->>A: saved, remove it from the outbox
  S1->>R: message:new
  R->>S2: message:new
  S2->>B: message:new
```

- **Never twice.** The client picks an id for each message. If the answer gets lost, it sends the message again and the unique index returns the one that is already stored.
- **In order.** The outbox sends one message after the other and waits while the connection is down.
- **Nothing missed.** After a reconnect the client loads the conversation again instead of trusting that it saw every event.

## The chat bubble on other websites

```mermaid
sequenceDiagram
  participant P as Page of the website
  participant L as widget.js
  participant F as Frame with the chat
  participant S as Server
  P->>L: loads the script
  L->>S: settings of this website, checked by address
  L->>P: draws the bubble
  Note over L,F: when it is opened, or an earlier chat exists
  L->>F: start, with the saved token or a signed identity
  F->>S: session
  F->>S: first message creates the visitor
  F->>L: token to keep, unread count
```

- `widget.js` is small and has no dependencies. The chat is a page of ours in a frame and reuses the screens, the socket and the outbox of the app. The two talk with `postMessage`, and both check who they are talking to.
- A visitor is a customer without a login who belongs to one website. They are created with the first message, so people who only look around leave nothing behind.
- The website can pass on who is signed in there as a JWT, signed by its server with the secret of that website. The same person then gets the same chats on every device, and a chat from before signing in comes along.

- A plan is a date on the website, checked whenever the bubble or the chat asks for it. No job has to run on time, which suits a server that sleeps. The daily check (EventBridge and Lambda, or a GitHub workflow) only sends emails about it. Somebody who has the chat open can still write until their access token ends, 15 minutes at most.

Why it works this way is in [decision 5](adr/0005-chat-bubble.md).

## Security

- The access token lasts 15 minutes and lives in memory only. The refresh token is an httpOnly cookie, changes with each use and is stored as a hash. If an old one shows up again, the session ends.
- Roles and switched-off accounts are read from the database for each request and each socket event, so changes apply at once. Ending a session also closes its sockets.
- Google and X use PKCE and a signed state, and Google also a nonce. A login is only linked to an existing account through an address the provider has verified.
- Files have an allowed type and size that are part of the signed link. Their bucket is private, and links to it last 5 minutes.
- Input is checked with zod, and messages are rendered as text, never as HTML.
- Only the page for the chat bubble can be shown in a frame, and only by the addresses an admin entered. All other pages refuse it.
- Rate limits apply per address, and for logins also per account.
- On AWS the load balancer has no public address. Every role can only do what its part needs.

## Scaling

| What grows | What happens |
| --- | --- |
| People online | ECS adds tasks when CPU passes 60% or memory 75%. Redis carries events between them. |
| Requests from one client | Sticky sessions keep long polling on one task. WebSockets stay there anyway. |
| Messages | Reads use the index on conversation and id. The next step would be sharding by conversation. |
| Files | They go from the browser straight to S3 and never pass through the server. |
| Emails | They wait in the queue. Lambda sends at the speed SES allows. |

Tasks keep nothing that matters, so any of them can stop. During a deployment a task leaves the load balancer, finishes its requests and closes its sockets, and the clients connect to another one.

What breaks when something fails:

- **Redis is down.** People on the same task can still chat. Others see new messages after a reload. Rate limits let requests through.
- **SES is down.** Emails wait and are tried again. After three attempts they go to the dead letter queue and an alarm fires.
- **MongoDB is down.** Nothing works, and messages wait in the outbox of the browser. The load balancer checks `/healthz`, which does not ask the database, so ECS does not replace healthy tasks in a loop. `/readyz` shows which connection is missing.

## Known limits

- **No transactions.** The message is saved first, then the counters of the conversation. A crash between the two leaves a counter that is off by one until the conversation is read.
- **Outbox in memory.** Messages that still wait are lost when the page is reloaded.
- **Events only live in memory.** If a task crashes right after saving a message, its email or notification is lost. An outbox collection or a change stream would close this gap.
- **Presence asks every task.** That is simple and always right, but with hundreds of tasks a counter in Redis would be cheaper.
- **Search** uses a regular expression over subject, name and address. It does not search inside messages and needs a search index once there are many customers.
- **Visitors are never removed** by themselves, and an admin cannot block one yet.
- **Uploaded files that were never sent** lose their database entry after a day, but the object stays in S3. Files are not scanned for viruses.
- **Not there yet:** automatic assignment, opening hours, deleting an account, and tracing across services.
