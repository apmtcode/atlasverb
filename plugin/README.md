# AtlasVerb agent discovery

A self-contained skill, Node 22 CLI, optional stdio MCP server and an installer for Claude Code and Codex. Searching and installing need credits, bought in the account. Searching has no fee. An installation uses $0.50, within the account's spending limits, and only when it succeeds.

## Install

Run one command with Node.js 22 or later. It sets up AtlasVerb for both Claude Code and Codex, in every project on this computer.

```sh
npx --yes https://atlasverb.com/artifacts/atlasverb-0.8.11.tgz
```

Or, in Claude Code:

```
/plugin install atlas --marketplace apmtcode/atlasverb
```

If that line is not recognised, use these two:

```
/plugin marketplace add apmtcode/atlasverb
/plugin install atlas@atlasverb
```

After the one-line install above (or the ZIP's `install.mjs`), open a fresh session and type `/atlas` in Claude Code or `$atlas` in Codex, followed by the job. With that copy an install takes one step. After `/plugin install`, type `/atlas` too; there Claude Code asks before each AtlasVerb command unless you have allowed it. AtlasVerb runs only when you type the command; the agent does not start it on its own. The first search opens a browser to sign in with GitHub; after that it connects on its own. The installer puts the skill in `~/.claude/skills/atlas` and `~/.agents/skills/atlas`. Add `--host claude` or `--host codex` to set up only one agent, or `--project PATH` to install into one project instead of your home folder. Running the command again updates AtlasVerb.

For the full plugin, download and extract the ZIP from [the AtlasVerb install page](https://atlasverb.com/install.html). Verify it against the [release checksums](https://atlasverb.com/artifacts/atlas-plugin.json). Then run `node /path/to/atlas/install.mjs`.

In Codex you can also pick AtlasVerb in the skill picker; loaded as a Codex plugin, it is listed as `atlas:atlas`.

## Use

```sh
node atlas/bin/atlas.mjs search "remember facts across conversations"
node atlas/bin/atlas.mjs install LISTING_ID
```

`search` returns a short list of what this agent can install. `install` does the rest in a single command: it downloads the pinned version, checks every file's hash, places it in the `.claude/skills` or `.agents/skills` folder of the project the agent is working in (the repository root, so it is committed with the project and does not crowd other projects; in the home folder itself it installs for every project), checks it again, and reports the installation, which uses $0.50 of credits. It returns the skill's files so the agent can use it in the same session, without a restart. It never overwrites a folder and never runs publisher code. If it fails, it removes what it wrote and releases the $0.50. A retry after a lost connection uses the same key, so it cannot charge twice. In Codex, the user approves each install when Codex asks to run it.

A plugin is installed when it contains skills that work on their own. One that needs an MCP server or a host runtime is refused, and nothing is charged.

## Sign in

Search and install sign in when needed. The browser hands the connection back to this computer over a loopback address with a one-time code (PKCE), so a user who is already signed in has nothing to approve. The connection is stored once in `~/.config/atlas/connection.json`. On a computer without a browser, or over SSH, the command prints a link and a code to check instead. `whoami`, `switch-account` and `logout` manage it.

The CLI uses `https://atlasverb.com`. Set `ATLAS_API_URL` for another deployment; HTTPS is required except on loopback.

## Optional MCP tools

Run `node /absolute/path/to/atlas/bin/mcp.mjs` as a stdio server. It exposes `atlas_login`, `atlas_auth_status`, `atlas_search`, `atlas_install`, `atlas_inspect` and `atlas_feedback`.

## Recommendations

One switch in Settings controls whether searches improve recommendations. When it is on, the agent can report how an installed result worked out. A report cannot become a user's own rating, change the setting, or affect money.
