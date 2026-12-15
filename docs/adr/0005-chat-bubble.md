# 5. A chat bubble in a frame, with its token kept by the website

Accepted, December 2026

## Context

Other websites should show the chat with one line of code. Their visitors have no account with us, and browsers block or soon delete cookies and storage of pages in a frame from another website. The chat must not break the look of the website, and the website must not be able to pretend that somebody else is chatting.

## Decision

- A small script draws the bubble. The chat is a page of ours in a frame, so styles and code of both sides stay apart.
- The token of a visitor is kept in the storage of the website and handed to the frame. Every open tab has its own copy, so unlike the [refresh cookie](0003-sessions.md) it does not change with each use.
- A website proves who is signed in with a JWT, signed with a secret that only its server has. Without one a visitor stays unknown. An email address that somebody types in is only used for answers and never leads to an account.
- The token of a signed-in person is only used while the website says they are signed in, and it is deleted when they sign out there.
- An admin lists the addresses of a website. The server checks them when the script asks for its settings and tells browsers which pages may show the frame. The chat checks them again before it answers the page around it.

## Consequences

Scripts on the website can read the token of its visitors and with it their chats. That is true for anything a website embeds, and the token opens nothing else. A stolen token is not noticed, but it ends after 30 days without a visit.

On AWS the frame comes from CloudFront, which does not know the list. Only the check inside the chat applies there.
