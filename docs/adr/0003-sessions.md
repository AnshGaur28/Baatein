# 3. Short access token, rotating refresh cookie

Accepted, December 2026

## Context

The first version kept a long-lived token in `localStorage`. Any script on the page could read it, and it could not be taken back. Sockets need a token as well, not only requests.

## Decision

- A signed access token that lasts 15 minutes is kept in memory and used for requests and sockets.
- A refresh token is kept in an httpOnly cookie that is only sent to the login routes. It changes with every use, and the database stores its hash.
- When a used refresh token comes back, the session ends. Ten seconds of tolerance cover two tabs that refresh at the same moment.

## Consequences

Signing out on every device works at once, and a stolen cookie is noticed. Each page load costs one extra request, and the user is read from the database on every request so that a switched-off account stops at once.
