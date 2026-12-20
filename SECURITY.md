# Security

## Reporting a vulnerability

Email contact@apismelliferatech.com with "Security" in the subject. Please include the connector version (`plugin.json`), the agent you used (Claude Code or Codex), and steps to reproduce. Do not open a public issue for a vulnerability.

We reply within 3 business days and tell you when a fix ships.

## What the connector does on your computer

- Sign-in opens your browser. A one-time code comes back to a listener on `127.0.0.1` that only this process can redeem. The connector never asks for a password in chat.
- The access token is saved in your user configuration folder, readable only by your account.
- An install downloads the skill's files, checks each one against its published SHA-256 and writes them only inside the project's skill folder. A file that does not match is discarded.
- Searches send a short description of the capability, never your conversation, files or personal data.
- After a skill has been used, the connector may send a quality report: the request ID, the listing ID and an outcome such as `task_succeeded`. It contains no user content.

## Supported versions

Only the latest release gets fixes. Update with the install command in the README.
