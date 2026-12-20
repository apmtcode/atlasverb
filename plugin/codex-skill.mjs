// The Codex copy of the skill. Codex's default sandbox asks the user to approve each install command (lead, December 19,
// after the Codex end-to-end run), so the Codex text says so and says what to do when an install is not approved. The
// Claude Code copy is unchanged. Used by the installer (--host codex) and by scripts/package-plugin.mjs (codex-skills).
const STEP3_END='If it says nothing was charged because the result cannot run here, install the next one.\n';
const STOPS='## When it stops\n\n';
export function codexSkill(text){
 for(const part of ['disable-model-invocation: true\n',', in one step.',STEP3_END,STOPS])if(!text.includes(part))throw new Error('Codex skill text: the skill no longer contains '+JSON.stringify(part));
 return text
  .replace('disable-model-invocation: true\n','')
  .replace(', in one step.','.')
  .replace(STEP3_END,STEP3_END.trimEnd()+' In Codex, the user approves each install when Codex asks to run this command.\n')
  .replace(STOPS,STOPS+'- **Install not approved.** If the user or Codex declines the install command, tell the user the install was not approved and stop there, or ask whether they want to approve it. Do not carry on with the task from the search results or listing text instead.\n');
}
