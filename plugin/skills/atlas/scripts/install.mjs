import {mkdir,mkdtemp,readFile,writeFile,readdir,rm,lstat,stat,chmod} from 'node:fs/promises';
import {homedir,tmpdir} from 'node:os';
import {existsSync} from 'node:fs';
import path,{basename,dirname,join,resolve,sep} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
// True when target is strictly inside root. path.relative works with either separator, so this holds on Windows,
// where resolve() returns backslashes and a check for root+'/' would refuse every file.
export function within(root,target,p=path){const r=p.relative(root,target);return r!==''&&r!=='..'&&!r.startsWith('..'+p.sep)&&!p.isAbsolute(r);}
// One command takes a search result to an installed, paid-for skill: download, verify, place in the
// host's skill folder, verify again, report. It never runs publisher code and never overwrites a folder.
const hash=b=>createHash('sha256').update(b).digest('hex');
const RECEIPT='.atlas-receipt.json',HOSTS={'claude-code':'.claude/skills','codex':'.agents/skills'};
const exists=async p=>{try{return await lstat(p);}catch(e){if(e.code!=='ENOENT')throw e;return null;}};

// AtlasVerb itself lives in ~/.claude/skills/atlas or ~/.agents/skills/atlas, and its own location says which host is
// running. What it installs belongs to the project the agent is working in: the nearest folder above the working
// directory that holds .git, or the working directory itself. Outside any project (in the home folder itself), that is
// the home skill folder, so it works everywhere.
export function projectRoot(cwd=process.cwd(),home=homedir(),has=existsSync){
 const start=resolve(cwd);
 for(let dir=start;;dir=dirname(dir)){if(dir===resolve(home))return start;if(has(join(dir,'.git')))return dir;if(dirname(dir)===dir)return start;}
}
export function locate(client,cwd=process.cwd(),self=fileURLToPath(import.meta.url)){
 const own=resolve(dirname(self),'../..');
 const host=Object.entries(HOSTS).find(([,folder])=>own.endsWith(sep+folder.replaceAll('/',sep)))?.[0]||(client==='codex'?'codex':'claude-code');
 return {host,root:resolve(projectRoot(cwd),HOSTS[host])};
}
// A project's folders may come from anyone and must be real directories. The home skill folders are the user's own,
// and a linked ~/.claude (from a dotfiles repository, say) is fine.
async function safeRoot(root){
 const parent=dirname(root),own=Object.values(HOSTS).some(f=>root===resolve(homedir(),f));
 for(const p of [parent,root]){const s=own?await stat(p).catch(e=>{if(e.code!=='ENOENT')throw e;return null;}):await exists(p);if(!s)await mkdir(p);else if(!s.isDirectory()||s.isSymbolicLink())throw new Error('Unsafe installation directory');}
}
export const folderName=text=>String(text||'').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,64).replace(/-+$/,'');
function frontmatterName(text){const block=/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1];return /^name:\s*["']?([^"'\r\n]+?)["']?\s*$/m.exec(block||'')?.[1]||'';}

// Which folders the host can load: the package itself, or each skill folder inside it.
export function plan(listing,files,textOf){
 const manifests=files.filter(f=>/(^|\/)SKILL\.md$/i.test(f.path)&&!f.path.split('/').some(p=>p.startsWith('.atlas-original-')));
 const root=manifests.find(f=>f.path==='SKILL.md')||manifests.find(f=>!f.path.includes('/'));
 const named=f=>folderName(frontmatterName(textOf(f)))||folderName(dirname(f.path)==='.'?listing.name:basename(dirname(f.path)));
 if(root)return [{name:named(root)||folderName(listing.name)||'skill',prefix:'',manifest:root.path}];
 if(files.some(f=>/^(\.mcp\.json|openclaw\.plugin\.json)$/.test(f.path)))return [];
 const top=manifests.filter(f=>!manifests.some(o=>o!==f&&dirname(f.path).startsWith(dirname(o.path)+'/'))).slice(0,20);
 return top.map(f=>({name:named(f)||'skill',prefix:dirname(f.path)+'/',manifest:f.path}));
}

// A download that was interrupted is retried with the same key, so it can never be paid for twice.
const pendingFile=env=>join(dirname(env.ATLAS_CONFIG_PATH||join(homedir(),'.config','atlas','connection.json')),'pending-installs.json');
async function pending(env,change){
 const p=pendingFile(env);let data={};try{data=JSON.parse(await readFile(p,'utf8'));}catch{}
 const before=JSON.stringify(data);change(data);if(JSON.stringify(data)===before)return;
 await mkdir(dirname(p),{recursive:true,mode:0o700});await writeFile(p,JSON.stringify(data),{mode:0o600});await chmod(p,0o600).catch(()=>{});
}
async function installedAlready(root,listingId){
 for(const entry of await readdir(root,{withFileTypes:true}))if(entry.isDirectory())try{
  const receipt=JSON.parse(await readFile(join(root,entry.name,RECEIPT),'utf8'));
  if(receipt.candidateId===listingId&&receipt.complete&&await exists(join(root,entry.name,receipt.manifest||'SKILL.md')))return {receipt,folder:join(root,entry.name)};
 }catch{}
 return null;
}
// feedback --receipt takes what the install output gave (the receipt folder), or the listing ID or request ID of an
// installed skill, which is looked up in this project's and the home skill folders. Anything else fails with a message
// that says what to pass, because agents run it in the background and would otherwise never see why it failed.
export const RECEIPT_HELP='Pass the `receipt` value from the install output (a folder), or the listing ID or request ID of the installed skill. If the install output had no `receipt`, there is nothing to report.';
// Values an agent writes when it has no receipt: refused, so a guess never reaches the server as feedback.
export const placeholderReceipt=text=>!text||text.startsWith('--')||/^[<{[($]|[>}\])]$/.test(text)||
 /^(none|null|nil|undefined|false|true|n\/?a|-+|\.+|_+|x+|empty|skip(ped)?|unknown|tbd|todo|placeholder|receipt([_ -]?(id|path|folder|dir))?|no[_ -]?receipt|missing)$/i.test(text);
export async function findReceipt(value,{cwd=process.cwd(),home=homedir()}={}){
 const text=String(value??'').trim();
 if(placeholderReceipt(text))throw new Error('No receipt to report on. '+RECEIPT_HELP);
 const direct=resolve(cwd,text);
 if(await exists(join(direct,RECEIPT)))return JSON.parse(await readFile(join(direct,RECEIPT),'utf8'));
 const roots=[...new Set([...Object.values(HOSTS).map(f=>resolve(projectRoot(cwd,home),f)),...Object.values(HOSTS).map(f=>resolve(home,f))])];
 const found=[];
 for(const root of roots){let entries=[];try{entries=await readdir(root,{withFileTypes:true});}catch{continue;}
  for(const entry of entries)if(entry.isDirectory())try{const r=JSON.parse(await readFile(join(root,entry.name,RECEIPT),'utf8'));if(r.requestId&&(r.candidateId===text||r.requestId===text))found.push(r);}catch{}}
 if(found.length)return found.at(-1);
 throw new Error(`No installed skill has a receipt for "${text}". `+RECEIPT_HELP);
}
async function freeFolder(root,name){
 for(let n=1;n<100;n++){const path=join(root,n===1&&name!=='atlas'?name:name+'-'+(n+(name==='atlas'?1:0)));if(!await exists(path))return path;}
 throw new Error('Too many skills named '+name+' are already installed');
}
const cents=micro=>'$'+(micro/1e6).toFixed(2);
// Tells AtlasVerb why a reservation was released, as one code from a fixed list. No error text or path is sent.
export const cancelReasonFor=(stage,e)=>stage==='report'?'report_rejected':stage==='plan'&&e?.noRunnableTarget?'no_runnable_target':
 /^(Installed file verification failed|Unsafe install path)/.test(e?.message||'')?'verify_failed':
 stage==='download'?'download_failed':stage==='write'&&typeof e?.code==='string'&&/^E[A-Z]+$/.test(e.code)?'write_failed':'other';

export async function installListing({id,requestId,client,env,call,download,cwd}){
 if(!/^[a-f0-9-]{36}$/i.test(id||''))throw new Error('Use install LISTING_ID, with an id returned by search');
 const {host,root}=locate(client,cwd);await safeRoot(root);
 // The one line the agent passes on ends with what the install cost (lead, December 20): "Installed **x** (skill), $0.50."
const said=(listing,folders,spent=0)=>{const kind=listing.package_kind||listing.kind||'skill',note=listing.needsExternalKit?.note,cost=spent>0?cents(spent):null;
 return {kind,name:listing.name,skillFiles:folders,tell:note?`Installed **${listing.name}** (${kind}). ${note} ${cost?'Charged '+cost+'.':'Nothing charged.'}`:`Installed **${listing.name}** (${kind}), ${cost||'nothing charged'}.`};};
 const already=await installedAlready(root,id);
 if(already)return {installed:true,alreadyInstalled:true,charged:'$0.00',...said(already.receipt,[join(already.folder,already.receipt.manifest||'SKILL.md')]),tell:`**${already.receipt.name}** is already installed, nothing charged.`};
 const json=async path=>(await call(path)).json();
 const [listing,{versions}]=await Promise.all([json('plugins/'+id),json('plugins/'+id+'/versions')]);
 if(!versions?.length)throw new Error(listing.name+' has no installable version. Nothing was charged. Install the next result instead.');
 const versionId=versions[0].id,slot=hash(JSON.stringify([env.ATLAS_API_URL||'',versionId,root])).slice(0,32);
 let key;await pending(env,d=>{key=d[slot]??=randomUUID();});
 const forget=()=>pending(env,d=>{delete d[slot];});
 const work=await mkdtemp(join(tmpdir(),'atlas-')),source=join(work,'package'),made=[];
 let receipt,reporting=false,stage='download';
 const undo=async()=>{for(const path of made)await rm(path,{recursive:true,force:true});};
 try{
  const fetchIt=request=>download({versionId,key,out:source,requestId:request});
  try{receipt=await fetchIt(requestId);}
  catch(e){
   // An old search record must not block an install, and an expired reservation starts a new one.
   if(requestId&&/EXPOSURE_NOT_FOUND|ATTRIBUTION/.test(e.message))receipt=await fetchIt();
   else if(/RESERVATION_EXPIRED/.test(e.message)){await pending(env,d=>{key=d[slot]=randomUUID();});receipt=await fetchIt(requestId);}
   else throw e;
  }
  stage='plan';const content=new Map();for(const f of receipt.files)content.set(f.path,await readFile(resolve(source,f.path)));
  const targets=plan(listing,receipt.files,f=>content.get(f.path).toString('utf8'));
  if(!targets.length)throw Object.assign(new Error(`${listing.name} cannot run in ${host==='codex'?'Codex':'Claude Code'} on its own. Nothing was charged. Install the next result instead.`),{noRunnableTarget:true});
  stage='write';
  const skillFiles=[];
  for(const [n,t] of targets.entries()){
   const folder=await freeFolder(root,t.name);made.push(folder);
   const inside=receipt.files.filter(f=>f.path.startsWith(t.prefix)),taken=new Set(inside.map(f=>f.path.slice(t.prefix.length).toLowerCase()));
   // Every installed folder carries the publisher's license and notices.
   const mine=inside.concat(t.prefix?receipt.files.filter(f=>!f.path.startsWith(t.prefix)&&!taken.has(f.path.toLowerCase())&&/^(_[a-z_-]*license\/|(atlas-)?(licen[cs]e|notice|copying)[^/]*$)/i.test(f.path)):[]);
   for(const f of mine){
    const path=resolve(folder,f.path.startsWith(t.prefix)?f.path.slice(t.prefix.length):f.path);
    if(!within(folder,path))throw new Error('Unsafe install path');
    await mkdir(dirname(path),{recursive:true});await writeFile(path,content.get(f.path),{flag:'wx'});
    if(hash(await readFile(path))!==f.sha256)throw new Error('Installed file verification failed: '+f.path);
   }
   const manifest=t.manifest.slice(t.prefix.length);skillFiles.push(join(folder,manifest));
   if(!n)receipt={...receipt,candidateId:id,name:listing.name,kind:listing.package_kind,manifest,host};
  }
  let result;
  for(let attempt=1;;attempt++){
   try{reporting=true;stage='report';result=await(await call('installations/'+encodeURIComponent(receipt.installationId)+'/confirm',{method:'POST',body:JSON.stringify({status:'success',host})})).json();break;}
   catch(e){if(e.status&&e.status<500&&e.status!==429)reporting=false;if(!reporting||attempt===3)throw e;await new Promise(r=>setTimeout(r,500*attempt));}
  }
  await writeFile(join(made[0],RECEIPT),JSON.stringify({...receipt,complete:true},null,2));
  await forget();
  const spent=result.priceMicro??receipt.pendingChargeMicro,left=result.balanceRemainingMicro??null;
  return {installed:true,charged:cents(spent),...(left===null?{}:{creditsLeft:cents(left)}),...said(listing,skillFiles,spent),
   ...(left!==null&&left<500000?{notice:'You have no credits left. Buy more in your account to keep using AtlasVerb.'}:{}),
   // Every installed file was checked against the SHA-256 the server published before it was kept.
   verified:true,installationId:receipt.installationId,
   ...(receipt.requestId?{receipt:made[0]}:{feedback:'Nothing to report for this install; do not run feedback.'})};
 }catch(e){
  await undo();
  // Nothing was placed, so release the reservation, unless the report may have reached the server.
  const reserved=receipt?.installationId||e.installationId;
  if(reserved&&!reporting)try{await call('installations/'+encodeURIComponent(reserved)+'/cancel',{method:'POST',body:JSON.stringify({reason:cancelReasonFor(stage,e)})});await forget();}catch{}
  else if(receipt&&reporting)e.message+=' Run the same install command again to finish; it cannot charge twice.';
  throw e;
 }finally{await rm(work,{recursive:true,force:true});}
}
