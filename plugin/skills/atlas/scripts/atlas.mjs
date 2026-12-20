#!/usr/bin/env node
import {readCredentials,saveCredentials,ensureSignedIn,loginCommand} from './auth.mjs';
import {installListing,locate,findReceipt,RECEIPT_HELP,within} from './install.mjs';
import {realpathSync} from 'node:fs';
import { mkdir,mkdtemp,writeFile,rm,readFile,lstat } from 'node:fs/promises';
import { resolve,dirname,basename } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
export function feedbackEventId(origin,requestId,candidateId,outcome){const h=createHash('sha256').update(JSON.stringify(['atlas-feedback-v1',origin,requestId,candidateId,outcome])).digest('hex');return h.slice(0,8)+'-'+h.slice(8,12)+'-8'+h.slice(13,16)+'-'+((parseInt(h[16],16)&3)|8).toString(16)+h.slice(17,20)+'-'+h.slice(20,32);}
const hash=b=>createHash('sha256').update(b).digest('hex');
const CHUNKED_FORMAT='atlas-plugin-bundle/v2', CHUNKED_TYPE='application/vnd.atlas.bundle-parts+json';
const PART_BYTES=4*1024**2, MAX_BUNDLE_FILES=4000;
const sha256Pattern=/^[a-f0-9]{64}$/;
export function normalizeArguments(args){
 args=[...args];if(args[0]==='discover')args[0]='search';
 if(args[0]==='search'&&args[1]==='--query'){if(!args[2]||args[2].startsWith('--'))throw new Error('Search query required');args.splice(1,2,args[2]);}
 return args;
}
export function decodeBundle(bytes,expected) {
 if(hash(bytes)!==expected)throw new Error('Artifact SHA256 mismatch');
 const b=JSON.parse(bytes);if(b.format!=='atlas-plugin-bundle/v1'||!Array.isArray(b.files)||!b.files.length||b.files.length>2000)throw new Error('Invalid bundle');
 const seen=new Set();let size=0;
 for(const f of b.files){if(typeof f.path!=='string'||!f.path||f.path==='.atlas-receipt.json'||f.path.startsWith('/')||f.path.includes('\\')||f.path.split('/').some(x=>!x||x==='.'||x==='..')||seen.has(f.path))throw new Error('Unsafe artifact path');seen.add(f.path);const content=Buffer.from(f.content,'base64');size+=content.length;if(size>10485760||hash(content)!==f.sha256)throw new Error('Invalid file integrity');}
 return b;
}
async function boundedBody(response, maxBytes) {
 if(Number(response.headers.get('content-length'))>maxBytes)throw Error('Artifact too large');
 const chunks=[];
 let size=0;
 for await(const chunk of response.body){
  size+=chunk.length;
  if(size>maxBytes)throw Error('Artifact too large');
  chunks.push(Buffer.from(chunk));
 }
 return Buffer.concat(chunks, size);
}

export async function decodeChunkedBundle(bytes, expected, fetchPart=fetch) {
 const envelope=JSON.parse(bytes);
 if(typeof envelope?.manifest!=='string'||typeof envelope.storageOrigin!=='string'||!Array.isArray(envelope.parts))throw Error('Invalid artifact delivery');
 const manifestBytes=Buffer.from(envelope.manifest,'base64');
 if(hash(manifestBytes)!==expected)throw Error('Artifact SHA256 mismatch');
 const manifest=JSON.parse(manifestBytes), origin=new URL(envelope.storageOrigin);
 if(origin.protocol!=='https:'||origin.origin!==envelope.storageOrigin||
    manifest?.format!==CHUNKED_FORMAT||typeof manifest.commit!=='string'||!/^[a-f0-9]{40}$/.test(manifest.commit)||
    !Array.isArray(manifest.files)||!manifest.files.length||manifest.files.length>MAX_BUNDLE_FILES||
    !Array.isArray(manifest.parts)||!manifest.parts.length||manifest.parts.length>8)throw Error('Invalid artifact delivery');

 const paths=new Set();
 let fileBytes=0;
 for(const file of manifest.files){
  if(typeof file?.path!=='string'||Buffer.byteLength(file.path)>1024||file.path.includes('\\')||
     /[\u0000-\u001f\u007f]/u.test(file.path)||file.path.split('/').some(x=>!x||x==='.'||x==='..'))throw Error('Unsafe artifact path');
  const path=file.path.normalize('NFC').toLowerCase();
  if(paths.has(path)||path.split('/')[0]==='.atlas-receipt.json')throw Error('Unsafe artifact path');
  paths.add(path);
  if(!Number.isSafeInteger(file.bytes)||file.bytes<0||file.bytes>8*PART_BYTES||
     typeof file.sha256!=='string'||!sha256Pattern.test(file.sha256))throw Error('Invalid file manifest');
  fileBytes+=file.bytes;
 }
 for(const path of paths){
  for(let prefix=path.lastIndexOf('/');prefix!==-1;prefix=path.lastIndexOf('/',prefix-1)){
   if(paths.has(path.slice(0,prefix)))throw Error('Unsafe artifact path');
  }
 }

 let partBytes=0;
 const required=new Map();
 for(const [index,part] of manifest.parts.entries()){
  if(typeof part?.sha256!=='string'||!sha256Pattern.test(part.sha256)||!Number.isSafeInteger(part.bytes)||
     part.bytes<1||part.bytes>PART_BYTES||(index<manifest.parts.length-1&&part.bytes!==PART_BYTES)||
     (required.has(part.sha256)&&required.get(part.sha256)!==part.bytes))throw Error('Invalid artifact part manifest');
  required.set(part.sha256,part.bytes);
  partBytes+=part.bytes;
 }
 if(partBytes!==fileBytes||envelope.parts.length!==required.size)throw Error('Invalid artifact part delivery');
 const links=new Map();
 for(const link of envelope.parts){
  if(!required.has(link?.sha256)||links.has(link.sha256)||typeof link.url!=='string')throw Error('Invalid artifact part delivery');
  const url=new URL(link.url);
  if(url.origin!==origin.origin||url.username||url.password||url.hash||
     url.pathname!=='/storage/v1/object/sign/plugin-artifacts/sha256/'+link.sha256||
     [...url.searchParams.keys()].join()!=='token'||!url.searchParams.get('token'))throw Error('Invalid signed artifact part URL');
  links.set(link.sha256,url);
 }

 const fetched=new Map();
 for(const [digest,size] of required){
  const response=await fetchPart(links.get(digest),{redirect:'error',signal:AbortSignal.timeout(30000)})
   .catch(()=>{throw Error('Artifact part could not be downloaded');});
  if(!response.ok)throw Error('Artifact part could not be downloaded');
  const part=await boundedBody(response,size);
  if(part.length!==size||hash(part)!==digest)throw Error('Artifact part SHA256 mismatch');
  fetched.set(digest,part);
 }
 const payload=Buffer.concat(manifest.parts.map(part=>fetched.get(part.sha256)),partBytes);
 let offset=0;
 const files=manifest.files.map(file=>{
  const content=payload.subarray(offset,offset+file.bytes);
  if(hash(content)!==file.sha256)throw Error('Invalid file integrity');
  offset+=file.bytes;
  return {path:file.path,sha256:file.sha256,content};
 });
 return {commit:manifest.commit,files,artifactSha256:expected};
}

export async function writeVerifiedBundleFiles(out,files){
 const canonical=files.find(file=>file.path==='SKILL.md');
 const caseVariant=file=>file!==canonical&&/^skill\.md$/i.test(file.path);
 const ordered=canonical&&files.some(caseVariant)?[canonical,...files.filter(file=>file!==canonical)]:files;
 const delivered=[];
 // An empty entry whose path is also a folder of other entries is a directory marker (some registry releases carry
 // them). It is not a file: skipping it keeps unpacking from failing with EEXIST on that folder.
 const EMPTY_SHA256='e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
 const directoryMarker=file=>file.sha256===EMPTY_SHA256&&!file.content?.length&&files.some(other=>other.path.startsWith(file.path+'/'));
 for(const file of ordered){
  if(directoryMarker(file))continue;
  const path=resolve(out,file.path);
  if(!within(out,path))throw Error('Unsafe path');
  const bytes=Buffer.from(file.content,'base64');
  await mkdir(dirname(path),{recursive:true});
  try{
   await writeFile(path,bytes,{flag:'wx'});
   delivered.push({path:file.path,sha256:file.sha256});
  }catch(error){
   if(error.code!=='EEXIST'||!canonical||!caseVariant(file))throw error;
   // Keep the canonical manifest in place. A case-insensitive volume makes
   // the author's other spelling resolve to that same file.
   const [existing,manifest]=await Promise.all([lstat(path),lstat(resolve(out,canonical.path))]);
   if(!existing.isFile()||!manifest.isFile()||existing.dev!==manifest.dev||existing.ino!==manifest.ino)throw error;
   const originalDirectory=await mkdtemp(resolve(out,'.atlas-original-'));
   await writeFile(resolve(originalDirectory,file.path),bytes,{flag:'wx'});
   delivered.push({path:basename(originalDirectory)+'/'+file.path,sourcePath:file.path,sha256:file.sha256});
  }
 }
 return delivered;
}

// Search filters on read or write. Agents guess other words; common ones are mapped, anything else searches without the
// filter rather than failing.
const OPERATION_WORDS={read:['read','get','fetch','query','search','find','lookup','list','analyze','analyse','inspect','review','audit','check','summarize','summarise','extract','view'],
 write:['write','create','generate','make','build','transform','convert','edit','update','modify','format','fix','draft','compose','rewrite','translate','refactor','produce']};
export function searchOperation(value){
 const word=String(value??'any').trim().toLowerCase();
 if(word==='any')return 'any';
 for(const [operation,words] of Object.entries(OPERATION_WORDS))if(words.includes(word))return operation;
 return 'any';
}

// Who made a result, so two skills with the same name can be told apart (lead, December 19, 2026). The listing pages'
// rule: a GitHub-verified creator is the maker; otherwise the registry handle in the slug is only the publisher; nothing
// else. An unverified GitHub owner is never shown as the maker.
const GITHUB_LOGIN=/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/,REGISTRY_HANDLE=/^(?:skill:)?@([A-Za-z0-9][A-Za-z0-9_.-]{0,63})\//;
export function madeBy(p){
 const a=p?.source_stats?.authorship;
 if(a&&(a.githubVerified===true||a.githubVerified==='true')&&GITHUB_LOGIN.test(a.creatorLogin||''))return 'Made by @'+a.creatorLogin;
 const handle=String(p?.slug||'').match(REGISTRY_HANDLE)?.[1];
 return handle?'Published by @'+handle:null;
}

// What an agent needs to pick one result: short, and only what it can install.
export function shortlist(found){
 const usable=(found.results||[]).filter(p=>p.downloadable&&p.eligibleForSelection!==false);
 return {...(found.feedback?.recorded?{requestId:found.requestId}:{}),results:usable.map(p=>({id:p.id,name:p.name,...(madeBy(p)?{by:madeBy(p)}:{}),kind:p.package_kind,summary:String(p.summary||'').replace(/\s+/g,' ').slice(0,300),...(p.language&&p.language!=='und'?{language:p.language}:{}),...(p.github_stars?{stars:p.github_stars}:{}),...(p.source_stats?.installs?{installs:p.source_stats.installs}:{}),...(p.needsExternalKit?.note?{note:p.needsExternalKit.note}:{})})),
  next:usable.length?'Pick the best match and run install ID'+(found.feedback?.recorded?' --request '+found.requestId:'')+'. The install runs within the user\'s spending limit.':'Nothing installable matched. Search once more with other words, then tell the user nothing suitable was found.'};
}
export async function main(args=process.argv.slice(2),env=process.env) {
 args=normalizeArguments(args);
 const [cmd,value]=args,flag=n=>args[args.indexOf(n)+1];
 const base=env.ATLAS_API_URL ?? (env.ATLAS_API_KEY ? '' : 'https://atlasverb.com');
 if(['help','--help','-h'].includes(cmd)){console.log('Usage: search "CAPABILITY" [--service NAME] [--operation read|write] [--language xx] [--kind any|skill|plugin] [--offline] [--limit 10] [--json] | install LISTING_ID [--request REQUEST_ID] | inspect LISTING_ID | whoami | login | switch-account | logout. discover --query "CAPABILITY" is an alias for search. Search and install sign in by themselves when needed. --offline keeps only results that work without network access; the search itself always goes to AtlasVerb. Searching has no fee; a successful installation uses $0.50 of credits.');return;}
 const host=locate(args.includes('--client')?flag('--client'):undefined).host;
 if(cmd==='doctor'){console.log(JSON.stringify({node:process.versions.node,apiConfigured:!!base,keyConfigured:!!env.ATLAS_API_KEY,paidDownloadRequires:'credits and available spending limit'}));return;}
 if(!base)throw new Error('Set ATLAS_API_URL'); const u=new URL(base);if(u.username||u.password||u.pathname!=='/'||u.search||u.hash||!(u.protocol==='https:'||u.protocol==='http:'&&['localhost','127.0.0.1'].includes(u.hostname)))throw new Error('Use an HTTPS Atlas origin (HTTP allowed only on loopback)');
 let credential=env.ATLAS_API_KEY||(await readCredentials(env,u.origin)).token;
 const authRequest=async(path,opts={},token=credential)=>{const r=await fetch(u.origin+'/api/v1/'+path,{...opts,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},signal:AbortSignal.timeout(30000),redirect:'error'});const b=await r.json().catch(()=>({}));if(!r.ok){const e=new Error(b.error||'AtlasVerb sign-in failed');e.status=r.status;throw e;}return b;};
 if(['login','logout','auth-status','whoami','switch-account'].includes(cmd)){await loginCommand(cmd,args,env,u.origin,authRequest);return;}
 const signIn=async()=>{if(env.ATLAS_API_KEY)return true;credential=await ensureSignedIn(env,u.origin,authRequest,args);return !!credential;};
 if(!credential&&!await signIn())return;
 const call=async(path,opts={},retry=true)=>{const r=await fetch(`${u.origin}/api/v1/${path}`,{...opts,headers:{'Content-Type':'application/json',...(credential?{Authorization:`Bearer ${credential}`} : {}),...opts.headers},signal:opts.signal??AbortSignal.timeout(60000),redirect:'error'});if(r.status===401&&retry&&!env.ATLAS_API_KEY&&['search','install'].includes(cmd)){await saveCredentials(env,u.origin,{});if(await signIn())return call(path,opts,false);}
  if(!r.ok){const b=await r.json().catch(()=>({}));const e=new Error((b.error||`Atlas HTTP ${r.status}`)+(b.actionUrl?' Open '+b.actionUrl:'')+(r.status===401?' Run login to sign in again.':''));e.status=r.status;if(b.code)e.code=b.code;if(b.actionUrl)e.actionUrl=b.actionUrl;throw e;}return r;};
 if(cmd==='cancel-install'){if(!value)throw new Error('Installation ID required');console.log(JSON.stringify(await(await call('installations/'+encodeURIComponent(value)+'/cancel',{method:'POST',body:JSON.stringify({reason:'user_cancelled'})})).json()));return;}
 if(cmd==='install'&&!args.includes('--target')){
  console.log(JSON.stringify(await installListing({id:value,requestId:args.includes('--request')?flag('--request'):undefined,client:args.includes('--client')?flag('--client'):undefined,env,call,download:options=>download(options)})));return;
 }
 if(cmd==='install'){
  // Copies a verified download into the host's skill folder so the agent never
  // writes host configuration directly. Every file is checked against the receipt.
  if(!value||!args.includes('--target'))throw new Error('Use install SOURCE_DIR --target INSTALLED_DIR');
  const source=resolve(value),target=resolve(flag('--target'));
  const receipt=JSON.parse(await readFile(resolve(source,'.atlas-receipt.json'),'utf8'));if(!receipt.installationId||!Array.isArray(receipt.files)||!receipt.files.length)throw new Error('Missing installation reservation/file inventory');
  let exists=true;try{await lstat(target);}catch(e){if(e.code!=='ENOENT')throw e;exists=false;}if(exists)throw new Error('Install target already exists: '+target);
  const staged=[];for(const f of receipt.files){if(typeof f.path!=='string'||f.path.includes('\\')||f.path.split('/').some(p=>p==='..'||p==='.'||!p)||!sha256Pattern.test(f.sha256||''))throw new Error('Unsafe receipt path');const from=resolve(source,f.path),to=resolve(target,f.path);if(!within(source,from)||!within(target,to))throw new Error('Unsafe install path');const info=await lstat(from);if(!info.isFile()||info.isSymbolicLink())throw new Error('Downloaded file is not a regular file: '+f.path);const bytes=await readFile(from);if(hash(bytes)!==f.sha256)throw new Error('Downloaded file verification failed: '+f.path);staged.push([to,bytes]);}
  for(const [file,bytes] of staged){await mkdir(dirname(file),{recursive:true});await writeFile(file,bytes,{flag:'wx'});}
  console.log(JSON.stringify({installed:target,files:staged.length,installationId:receipt.installationId,next:'After the host loads it, run confirm-install SOURCE_DIR --target INSTALLED_DIR --host HOST'}));return;
 }
 if(cmd==='confirm-install'){
  if(!value||!args.includes('--target')||!args.includes('--host'))throw new Error('Use confirm-install SOURCE_DIR --target INSTALLED_DIR --host HOST');
  const receipt=JSON.parse(await readFile(resolve(value,'.atlas-receipt.json'),'utf8'));if(!receipt.installationId||!Array.isArray(receipt.files)||!receipt.files.length)throw new Error('Missing installation reservation/file inventory');
  const target=resolve(flag('--target'));for(const f of receipt.files){if(typeof f.path!=='string'||f.path.includes('\\')||f.path.split('/').some(p=>p==='..'||p==='.'||!p))throw new Error('Unsafe receipt path');const file=resolve(target,f.path);if(!within(target,file))throw new Error('Unsafe target path');const info=await lstat(file);if(!info.isFile()||info.isSymbolicLink()||hash(await readFile(file))!==f.sha256)throw new Error('Installed file verification failed: '+f.path);}
  const result=await(await call('installations/'+encodeURIComponent(receipt.installationId)+'/confirm',{method:'POST',body:JSON.stringify({status:'success',host:flag('--host')})})).json();console.log(JSON.stringify({installationId:receipt.installationId,status:result.installation.status,accruedMicro:result.accruedMicro??result.priceMicro,collectedMicro:result.collectedMicro??0,balanceSpentMicro:result.balanceSpentMicro??0,balanceRemainingMicro:result.balanceRemainingMicro??null,creditSpentMicro:result.creditSpentMicro??0,paymentSource:result.paymentSource||'prepaid',...(receipt.requestId?{requestId:receipt.requestId,candidateId:receipt.candidateId||result.installation.plugin_id,...(receipt.feedbackUrl?{feedbackUrl:receipt.feedbackUrl}:{})}:{})}));return;
 }
 if(cmd==='feedback'){
  let requestId=value,candidateId=args.includes('--candidate')?flag('--candidate'):null;
  if(args.includes('--receipt')){const at=args.indexOf('--receipt'),receipt=await findReceipt(args[at+1]).catch(e=>{console.log(JSON.stringify({reported:false,reason:e.message}));throw e;});if(receipt.origin&&receipt.origin!==u.origin)throw new Error('Receipt belongs to another Atlas origin');requestId=receipt.requestId;candidateId=receipt.candidateId;}
  if(!requestId||!candidateId||!args.includes('--outcome'))throw new Error('Use feedback --receipt RECEIPT --outcome OUTCOME, or feedback REQUEST_ID --candidate LISTING_ID --outcome OUTCOME. '+RECEIPT_HELP);
  console.log(JSON.stringify(await(await call('recommendations/feedback',{method:'POST',signal:AbortSignal.timeout(5000),body:JSON.stringify({eventId:args.includes('--event')?flag('--event'):feedbackEventId(u.origin,requestId,candidateId,flag('--outcome')),requestId,candidateId,outcome:flag('--outcome')})})).json()));return;
 }
 if(cmd==='search'){if(!value)throw new Error('Search query required');const found=await(await call('discover',{method:'POST',body:JSON.stringify({query:value,constraints:{network:args.includes('--offline')?'offline':'any',platform:args.includes('--platform')?flag('--platform'):'any'},services:args.includes('--service')?flag('--service').split(','):[],operation:searchOperation(args.includes('--operation')?flag('--operation'):'any'),limit:args.includes('--limit')?Number(flag('--limit')):10,kind:args.includes('--kind')?flag('--kind'):'any',client:args.includes('--client')?flag('--client'):host,...(args.includes('--language')?{language:flag('--language')}:{}),mode:args.includes('--mode')?flag('--mode'):'hybrid',ranking:args.includes('--ranking')?flag('--ranking'):'default',excludeIds:args.includes('--exclude')?flag('--exclude').split(','):[]})})).json();console.log(args.includes('--json')?JSON.stringify(found,null,2):JSON.stringify(shortlist(found)));return;}
 if(['inspect','versions'].includes(cmd)){if(!value)throw new Error('Plugin ID required');console.log(JSON.stringify(await(await call(`plugins/${encodeURIComponent(value)}${cmd==='versions'?'/versions':''}`)).json(),null,2));return;}
 if(cmd!=='download'||!value||!args.includes('--key')||!args.includes('--out'))throw new Error('Unknown command. Run --help.');
 console.log(JSON.stringify({directory:resolve(flag('--out')),...await download({versionId:value,key:flag('--key'),out:flag('--out'),approvalId:args.includes('--approval')?flag('--approval'):null,requestId:args.includes('--request')?flag('--request'):undefined})}));
 return;
 async function download({versionId,key,out:folder,approvalId=null,requestId}){
 const out=resolve(folder); // Reserve a brand-new directory before charging. Never follow existing paths or overwrite.
 await mkdir(out,{recursive:false});
 let delivered=false, installationId;
 try {
  const response=await call('downloads',{method:'POST',headers:{'Idempotency-Key':key},body:JSON.stringify({
   versionId,approvalId,
   ...(requestId?{requestId}:{}),delivery:CHUNKED_FORMAT,
  })});
  installationId=response.headers.get('X-Atlas-Installation');
  const bytes=await boundedBody(response,10*1024**2), expected=response.headers.get('X-Atlas-SHA256');
  const bundle=response.headers.get('content-type')===CHUNKED_TYPE
   ?await decodeChunkedBundle(bytes, expected):decodeBundle(bytes, expected);
  const files=await writeVerifiedBundleFiles(out,bundle.files);
  const receipt={
   origin:u.origin,
   ...(response.headers.get('X-Atlas-Candidate')?{candidateId:response.headers.get('X-Atlas-Candidate')}:{}),
   ...(response.headers.get('X-Atlas-Feedback')?{feedbackUrl:response.headers.get('X-Atlas-Feedback')}:{}),
   paymentSource:response.headers.get('X-Atlas-Funding')||'prepaid',
   ...(response.headers.get('X-Atlas-Request')?{requestId:response.headers.get('X-Atlas-Request')}:{}),
   installationId,artifactSha256:bundle.artifactSha256??hash(bytes),versionId,operationKey:key,
   pendingChargeMicro:Number(response.headers.get('X-Atlas-Price-Micro')),chargedMicro:0,
   commit:bundle.commit,files,
  };
  await writeFile(resolve(out,'.atlas-receipt.json'),JSON.stringify(receipt,null,2),{flag:'wx'});
  delivered=true;
  let activitySynced=true;
  try {await call('installations/'+encodeURIComponent(installationId)+'/delivered',{method:'POST',body:'{}'});}
  catch {activitySynced=false;}
  return {...receipt,activitySynced};
 } catch(error) {
  if(!delivered&&/^[a-f0-9-]{36}$/i.test(installationId??'')){
   error.installationId=installationId;error.message+='. Retry with the same operation key, or cancel installation '+installationId+'.';throw error;
  }
  throw error;
 } finally {
  if(!delivered)await rm(out,{recursive:true,force:true});
 }
}
}
if(process.argv[1]&&realpathSync(process.argv[1])===realpathSync(fileURLToPath(import.meta.url)))main().catch(e=>{console.error(e.message);process.exitCode=1;});
