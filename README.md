# Baatein

[![CI](https://github.com/AnshGaur28/Baatein/actions/workflows/ci.yml/badge.svg)](https://github.com/AnshGaur28/Baatein/actions/workflows/ci.yml)

Live customer support chat. Customers write to the team from a web page, agents answer from a shared inbox, and admins look after the team and the numbers.

Built with React, Express, Socket.IO and MongoDB. Ready to run on AWS with Terraform.

**Try it: https://chatapp-support.onrender.com**

- Write a message on the start page, sign up with email or Google, and the conversation opens. Attach a photo or a PDF, close the tab, come back: it is all there.
- It runs on free plans (Render, MongoDB Atlas, Backblaze B2, Brevo). The server sleeps when nobody uses it, so the first visit can take about a minute. After that it is fast.
- Login with X is built in but switched off on this copy, because X charges for its API.

![Shared inbox of the team](docs/images/inbox.png)

| Start page | Admin panel |
| --- | --- |
| ![Start page](docs/images/start.png) | ![Admin overview](docs/images/admin.png) |

## What it does

**Customers**
- Sign up with email, Google or X, then write the first message. No form to fill in.
- See when the team is online, when somebody types and when a message was read.
- Send pictures and documents, up to 10 MB each.
- Keep writing while the connection is down. Messages go out in order once it returns.
- Get an email when a reply arrives while they are away, and rate the conversation at the end.

**Agents**
- A shared queue, their own conversations, those of the team and the resolved ones, with search.
- Answering a waiting conversation takes it. Two agents can never both take the same one.
- Pass a conversation to a colleague with a note that the customer does not see.
- Saved replies, internal notes, and the history of each customer next to the chat.

**Admins**
- Invite colleagues by email, change their role or switch off an account at once.
- Conversations per day, typical time to the first reply and ratings, per team and per agent.
- Company name, welcome message and saved replies.
- A chat bubble for other websites, see below.
- Several companies in one installation, each with its own team, websites and chats. The company that runs Baatein adds them and looks after their plans, but cannot read their chats.

Light and dark mode, and every screen works on a phone.

## Chat bubble for your website

1. As an admin, open Admin, Websites and add the website with its address, a colour and a greeting.
2. Paste the line it shows into every page, just before `</body>`:

   ```html
   <script async src="https://your-baatein/widget.js" data-website="KEY"></script>
   ```

Visitors write without an account and find their chat again on the next visit. The team answers in the inbox as usual, can filter it by website, and sees the page somebody wrote from.

A website can have a monthly or yearly plan with an end date. 7 days after that date the bubble disappears until an admin extends the plan. The key stays the same. Baatein takes no payments, so an admin extends a plan by hand. A daily check can email the owner of the website 7 days before a plan ends, when it has ended and when the chat is off. It needs a scheduler: on AWS that is part of `infra/`, otherwise see [below](#put-it-online-for-free).

If people can sign in on your website, the chat can know who they are. Your server signs a JWT (HS256) with the secret from the same page, and your page passes it on:

```js
// On your server, with jose. Never send the secret to the browser.
const token = await new SignJWT({ sub: user.id, name: user.name, email: user.email })
  .setProtectedHeader({ alg: 'HS256' })
  .setExpirationTime('24h')
  .sign(new TextEncoder().encode(process.env.BAATEIN_SECRET));
```

```js
// In the page. This works before the script has loaded, too.
window.Baatein = window.Baatein || [];
Baatein.push(['setUser', token]); // null after signing out
Baatein.push(['open']); // or close
Baatein.push(['hide']); // or show, for pages that should not have the bubble
Baatein.push(['on', 'message', ({ from, text }) => console.log(from, text)]); // or unread, with { count }
```

If your website has a content security policy, allow the address of Baatein in `script-src`, `connect-src` and `frame-src`.

## Run it

With Docker, everything starts with one command on http://localhost:8080:

```bash
docker compose up --build
```

Emails are not sent here. Their links appear in the log of the server: `docker compose logs -f server`.

Create the first admin, then sign in at `/login`:

```bash
docker compose exec server node scripts/setAdminPassword.js you@example.com
```

### Put it online for free

[render.yaml](render.yaml) runs the whole app as one free service on [Render](https://render.com/docs/free), with a free MongoDB Atlas database.

1. In Atlas, create a free cluster and a database user, and allow access from everywhere (`0.0.0.0/0`), because free services have no fixed address.
2. In Render, choose New, Blueprint, and pick this repository.
3. Fill in what it asks for: `MONGO_URI` with the address from Atlas, and the email address and password of the first admin.

Every push to `main` is then released once its checks pass. Good to know:

- The service sleeps after 15 minutes without visitors, and the next visit takes about a minute.
- Add these in Render, under Environment, to switch on more. Each one is free:

  | What | Settings |
  | --- | --- |
  | Emails with [Brevo](https://www.brevo.com) | `BREVO_API_KEY`, `EMAIL_FROM` (a sender verified in Brevo) |
  | Files in [Backblaze B2](https://www.backblaze.com/cloud-storage) | `UPLOADS_BUCKET`, `AWS_REGION`, `AWS_ENDPOINT_URL`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` |
  | Sign in with Google | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |

  Without email, invitations can still be copied as a link. Without a bucket, files from chats are lost when the service restarts.
- Emails about plans that end need something that starts the check every day. [plan-check.yml](.github/workflows/plan-check.yml) does that with GitHub Actions, which is free for public repositories. In GitHub, under Settings, Secrets and variables, Actions, add the variable `APP_URL` with the address of the app and the secret `JOBS_SECRET` with the same value as in Render. GitHub pauses schedules after 60 days without activity in the repository. Chats still end on time then, only the emails stop.
- Problems can be posted to a Slack channel: errors in the app, at most once an hour each, and the app or its database not answering ([health.yml](.github/workflows/health.yml) looks four times a day). Alerts never contain what people typed. In Slack, create an app with an [incoming webhook](https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/) for the channel. Add its address as `SLACK_WEBHOOK_URL` in Render and as a secret in GitHub, under Settings, Secrets and variables, Actions. GitHub also needs the variable `APP_URL` with the address of the app.
- One service is the limit. For more, use AWS.

### For development

You need Node 22 or newer and MongoDB 7 or newer. `docker compose up -d mongo redis` starts the databases only.

1. Set up the server. Copy `.env.example` to `.env` and fill in `JWT_SECRET`. With the MongoDB from compose, use `mongodb://127.0.0.1:27017/baatein?directConnection=true` as `MONGO_URI`.

   ```bash
   cd server && npm install && npm run dev
   ```

2. Start the client in a second terminal and open http://localhost:5174.

   ```bash
   cd client && npm install && npm run dev
   ```

3. Create an admin with `npm run set-admin-password -- you@example.com` in `server`.

To try social login, set the client id and secret of Google or X in `.env` and register the redirect address that is written there. The buttons appear by themselves.

## Tests

```bash
cd server && npm test
```

```bash
cd client && npm test
```

The server tests start the real server with real sockets against a temporary MongoDB, and a stand-in for Google and X. Set `TEST_REDIS_URL` to include the test with two servers.

## Update from version 1

Version 2 uses the same database, but not everything comes along. Take a backup, then run this before starting the new server:

```bash
cd server && npm run migrate
```

- Users stay. Where several users shared an email address, the newest keeps it.
- Customers had no password before. They sign up again with the same address and get their account back.
- Admins set a new password with `npm run set-admin-password -- <username>`.
- Old messages stay in the database but are not shown, because they were not tied to a conversation.

## More

- [Architecture](docs/ARCHITECTURE.md): how it works, how it scales and what is missing
- [Decisions](docs/adr): why it was built this way
- [Infrastructure](infra/README.md): setting it up on AWS
- [Changelog](CHANGELOG.md)
