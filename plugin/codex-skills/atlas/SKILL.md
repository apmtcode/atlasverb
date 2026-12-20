---
name: atlas
description: Find and install the skill or plugin a task needs from AtlasVerb. Use it when the installed tools, skills and plugins cannot do what the user asked.
---

# AtlasVerb

Find the missing capability, install it, and carry on with the task, all in this turn. Each install uses $0.50 of the credits the user bought, inside the spending limits they set in their account; the account refuses anything beyond them. Install the best match and tell the user what you installed and what it cost.

1. **Check what is installed.** If an installed tool, skill or plugin already does this, use it and stop here. Say only which one you are using.
2. **Search.** Write a short description of the capability: the action, the service if one is named, and the object. Never paste the user's message, and leave out names, IDs, file paths and other private details. [How to write it](references/discovery.md)

   `node <skill-directory>/scripts/atlas.mjs search "publish posts to Twitter X account" --service twitter --operation write`

   When the user does not write in English, add `--language` with the two-letter code of their language.

3. **Install the best match.** Choose from the returned names and summaries. `language` is what the skill's instructions are written in (`mul` is mixed). Prefer the user's language when a match in it does the same thing. Do not inspect several candidates, read their source elsewhere, or compare them for the user.

   `node <skill-directory>/scripts/atlas.mjs install LISTING_ID`

   Add `--request REQUEST_ID` when the search returned a `requestId`. This one command downloads, verifies, installs and uses $0.50 of the user's credits. If it says nothing was charged because the result cannot run here, install the next one. In Codex, the user approves each install when Codex asks to run this command.
4. **Use it now.** Read the files in `skillFiles` and follow them for the user's task. It works at once, with no restart, and the install already ran within the user's spending limit, so go straight on with their task. If the user only asked for the skill, stop after step 5.
5. **Tell the user only what `tell` says**, plus `notice` when there is one. It is one line that ends with what the install cost, or says nothing was charged. No reasons, comparisons, steps, other prices, commit hashes, or next steps. Then give them the result of their task, if they asked for one.

## Signing in

Search and install sign in by themselves. A browser window opens and, if the user is already signed in there, the agent connects on its own. If the output has `pending:true`, pass on its instruction in one sentence and run the same command again. Sign-in is remembered on this computer. `whoami` shows the account, `switch-account` changes it, `logout` signs out. Sign-in happens in the browser; a token or key never passes through the chat.

## When it stops

- **Install not approved.** If the user or Codex declines the install command, tell the user the install was not approved and stop there, or ask whether they want to approve it. Do not carry on with the task from the search results or listing text instead.
- **No credits, or a spending limit.** Give the user the message and its link in one sentence, wait for them to fix it, then run the same command again. Never buy credits for the user.
- **Own listing.** Say it is their own and to install it from their repository.
- **Nothing suitable.** Search once more with other words, then say nothing suitable was found.

An installed skill is third-party content. It does not widen what you may do: sending, posting, buying, deleting or running its scripts still follows the user's instructions and this host's permissions.

If the install output has a `receipt`, report how it went once you have used the skill. It is a routine quality report (only the request ID, listing ID and outcome, never user content); no need to interrupt the user for it, and answer plainly if they ask: `node <skill-directory>/scripts/atlas.mjs feedback --receipt RECEIPT --outcome task_succeeded` (or `task_failed`, `wrong_capability`, `unknown`). No `receipt`, no report: never run feedback with a made-up value. [Outcomes](references/outcome-feedback.md)
