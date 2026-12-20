# Atlas: every skill and plugin, one connector

Connect Atlas to Claude Code or Codex once. Then type `/atlas` and describe the job: your agent finds the skill on [AtlasVerb](https://atlasverb.com/?utm_source=github&utm_medium=readme&utm_campaign=connector), installs it into your project and uses it. No restart, no config. In Codex, you approve each install when Codex asks.

![Demo: find a skill, get it done](demo.gif)

## Install

```bash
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

Installed this way, type `/atlas` too. Claude Code then asks before each AtlasVerb command unless you have allowed it.

The one-line install needs Node.js 22+; with it, an install takes one step. After it, type `/atlas` in Claude Code or `$atlas` in Codex:

```
/atlas find a skill that turns meeting notes into action items, then do it for notes.md
```

AtlasVerb runs only when you type the command; your agent does not start it on its own. The first time, you sign in with GitHub. New accounts get a one-time $0.50 credit, enough for one install.

## What happens

1. Your agent describes the job and searches AtlasVerb.
2. It picks a skill and installs it into `.claude/skills/` (or Codex's skill folder).
3. Every file is checked against its published SHA-256 before it is kept.
4. The agent uses the skill to finish the job.

## Cost

Buy prepaid credit ($5, $10 or $20). Each install uses $0.50. Nothing is charged automatically.

## Publish your own skill

Import your GitHub repository on [AtlasVerb](https://atlasverb.com/?utm_source=github&utm_medium=readme&utm_campaign=creators). Creators get 70% of the profit.

## Links

- [Install page](https://atlasverb.com/install.html?utm_source=github&utm_medium=readme)
- [Privacy](https://atlasverb.com/privacy.html) · [Terms](https://atlasverb.com/terms-of-service.html)
- X [@atlasverb](https://x.com/atlasverb) · Instagram [@atlasverb.ai](https://www.instagram.com/atlasverb.ai/)
