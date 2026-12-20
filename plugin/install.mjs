#!/usr/bin/env node
// One command installs AtlasVerb for Claude Code and Codex together, once for every project on this computer.
// It only writes the AtlasVerb skill folder, never agent settings, and never runs publisher code.
// --host codex|claude installs for one agent only; --project PATH installs into one project instead.
import {cp,mkdir,lstat,stat,readFile,writeFile,rm} from 'node:fs/promises';
import {codexSkill} from './codex-skill.mjs';
import {resolve} from 'node:path';
import {homedir} from 'node:os';
import {fileURLToPath} from 'node:url';
const args=process.argv.slice(2),get=n=>args.includes(n)?args[args.indexOf(n)+1]:undefined;
const host=get('--host'),project=get('--project'),base=resolve(project||get('--home')||homedir());
if(host!==undefined&&!['codex','claude'].includes(host))throw new Error('--host must be codex or claude, or leave it out to install for both.');
const hosts=host?[host]:['claude','codex'];
const folder={codex:'.agents/skills',claude:'.claude/skills'};

async function install(host){
 const path=resolve(base,folder[host],'atlas');
 // In a project, which may come from anyone, existing parents must be real directories, never links elsewhere. In the
 // home folder they are the user's own, and a linked ~/.claude (from a dotfiles repository, say) is fine.
 let cursor=base;for(const part of folder[host].split('/')){cursor=resolve(cursor,part);try{const s=await (project?lstat:stat)(cursor);if(!s.isDirectory()||s.isSymbolicLink())throw new Error('Unsafe installation directory');}catch(e){if(e.code!=='ENOENT')throw e;await mkdir(cursor);}}
 // Reinstalling replaces an earlier AtlasVerb copy in place. Sign-in lives elsewhere and is kept.
 let updated=false;try{const s=await lstat(path);if(!s.isDirectory()||s.isSymbolicLink())throw new Error('Unsafe installation directory');const skill=await readFile(resolve(path,'SKILL.md'),'utf8').catch(()=>'');const script=await lstat(resolve(path,'scripts/atlas.mjs')).catch(()=>null);if(!/^name: atlas$/m.test(skill)||!script?.isFile())throw new Error('A different skill named atlas is already installed at '+path+'; move it before installing AtlasVerb');await rm(path,{recursive:true});updated=true;}catch(e){if(e.code!=='ENOENT')throw e;}
 await cp(fileURLToPath(new URL('./skills/atlas/',import.meta.url)),path,{recursive:true,errorOnExist:true,force:false});
 // Keep each installed host frontmatter valid while preserving explicit-only activation.
 if(host==='codex'){const file=resolve(path,'SKILL.md');await writeFile(file,codexSkill(await readFile(file,'utf8')));}
 // The user just chose to install this, so Claude Code need not ask before each AtlasVerb command. Only these exact
 // commands of this exact copy are covered, not node in general.
 else if(!/[\s,()*]/.test(path)){const file=resolve(path,'SKILL.md'),script=resolve(path,'scripts/atlas.mjs'),alias=project?'.claude/skills/atlas/scripts/atlas.mjs':'~/.claude/skills/atlas/scripts/atlas.mjs';await writeFile(file,(await readFile(file,'utf8')).replace('disable-model-invocation: true\n','disable-model-invocation: true\nallowed-tools: '+[script,alias].flatMap(p=>['search','install','whoami','login','feedback'].map(c=>`Bash(node ${p} ${c} *)`)).join(', ')+'\n'));}
 return {host,installed:path,updated};
}

const results=[];for(const h of hosts)results.push(await install(h));
const use={claude:'/atlas in Claude Code',codex:'$atlas in Codex'};
const where=project?'in this project':'in any project';
console.log(JSON.stringify({...(results.length===1?results[0]:{installed:results}),scope:project?'project':'user',next:'Open a new session and use '+hosts.map(h=>use[h]).join(' or ')+' '+where+'.'+(hosts.includes('codex')?' In Codex, you approve each install when Codex asks.':'')}));
