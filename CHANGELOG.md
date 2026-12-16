# Changelog

All notable changes to this project are written down here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- A chat bubble for other websites. Admins add a website under Admin, Websites and paste one line into its pages. Visitors chat without an account, and the website can tell who is signed in there with a signed token. Pages can open, close and hide it.
- Several companies can use one installation. Each has its own team, websites, chats, numbers, name and saved replies. The company that runs it adds the others under Admin, Companies and looks after their plans, but cannot read their chats.
- Each website can have a monthly or yearly plan. The chat ends 7 days after the last paid day and comes back, with the same key and all chats, when an admin extends the plan. Payments are not part of it.
- A daily check emails the owner of the website before a plan ends, when it has ended and when the chat is off. EventBridge and a Lambda start it on AWS, a scheduled GitHub workflow does it for free elsewhere.
- The inbox and the list of all conversations can be filtered by website. Next to a chat the team sees the website, the page somebody wrote from and their device.
- Errors, a failed daily check and an app that does not answer can be posted to a Slack channel.
- A nightly backup of the databases, encrypted and kept for 14 days in a private bucket. It is free and off until its settings exist, see [Backups](README.md#backups).

### Changed

- The app is now called Baatein. The migration renames the company name too, unless an admin already chose another one.
- A privacy policy page, linked from the start and sign-in pages.
- Only the company that runs the installation sets and extends plans. Everything that was there before belongs to that company.
- Somebody who already has an account gets an invitation by email only. Admins no longer see that link, and a link they did see no longer confirms the email address.

### Fixed

- A tab that was open during a release no longer turns blank on the next page. It loads the new version by itself.

## [2.0.0] - 2026-12-15

A new version of the whole app. It needs a database migration, see [Update from version 1](README.md#update-from-version-1).

### Added

- Conversations that are kept, with search, ratings, internal notes, transfers and saved replies.
- Sign-up with email confirmation, password reset, and login with Google and X.
- An agent role, invites by email, and an admin area with numbers, team and settings.
- Files from chats in S3, or on the local disk during development.
- Notifications in the app, on the desktop and by email.
- Messages written while offline are sent once the connection is back.
- Read receipts, typing indicators and online status.
- Several servers side by side, connected through Redis.
- Health checks, structured logs, rate limits and a clean shutdown.
- Docker images, a compose file, CI, a deploy workflow and Terraform for AWS.
- The server can serve the client itself, and `render.yaml` runs everything as one free service.
- Without AWS, emails can go through Brevo and files to any storage that speaks S3, such as Backblaze B2, through the server.

### Changed

- **Breaking:** the API lives under `/api/v1` and the socket events have new names.
- **Breaking:** customers have accounts with a password. The role `client` is now `customer`.
- **Breaking:** the server reads `MONGO_URI`, `JWT_SECRET` and `APP_URL`, and does not start without them.
- The client was rebuilt with Tailwind CSS and replaces Chakra UI.

### Removed

- Chat rooms and the messages stored on users. Old messages stay in the database but are not shown.

### Fixed

- Any password was accepted on login.
- A login with an unknown user name stopped the server.
- Tokens contained the hash of the password.
- Anybody could sign up as an admin.

## [1.0.0] - 2024-05-07

- First version: chat rooms between customers and admins, with file upload.
