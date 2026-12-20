import {mkdir,readFile,writeFile,lstat,chmod} from 'node:fs/promises';import {homedir} from 'node:os';import {join,dirname} from 'node:path';import {spawn} from 'node:child_process';import {fileURLToPath} from 'node:url';
// One private credential file per user account on this computer, shared by every project and
// kept when the connector is removed or reinstalled. Sign out or switch accounts to replace it.
const file=env=>env.ATLAS_CONFIG_PATH||join(homedir(),'.config','atlas','credentials.json');
export async function readCredentials(env,origin){try{const p=file(env);if((await lstat(p)).isSymbolicLink())throw Error('Credential file must not be a symlink');const b=JSON.parse(await readFile(p,'utf8'));return b.origins?.[origin]||{};}catch(e){if(e.code==='ENOENT')return {};throw e;}}
export async function saveCredentials(env,origin,value){const p=file(env);await mkdir(dirname(p),{recursive:true,mode:0o700});let data={origins:{}};try{if((await lstat(p)).isSymbolicLink())throw Error('Credential file must not be a symlink');data=JSON.parse(await readFile(p,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}data.origins??={};data.origins[origin]=value;await writeFile(p,JSON.stringify(data),{mode:0o600});await chmod(p,0o600);}
const print=value=>console.log(JSON.stringify(value));
// Opens the sign-in page in the default browser. The printed link remains the fallback.
export function openBrowser(url,env,platform=process.platform,run=spawn){
 if(env.ATLAS_NO_BROWSER||env.CI||!/^https?:\/\//.test(url))return false;
 // A remote shell has no browser of the user's, and Linux needs a desktop to open one.
 if(env.SSH_CONNECTION||env.SSH_TTY||platform==='linux'&&!env.DISPLAY&&!env.WAYLAND_DISPLAY)return false;
 const [command,args]=platform==='darwin'?['open',[url]]:platform==='win32'?['rundll32',['url.dll,FileProtocolHandler',url]]:['xdg-open',[url]];
 try{const child=run(command,args,{stdio:'ignore',detached:true});child.on?.('error',()=>{});child.unref?.();return true;}catch{return false;}
}
async function whoami(request,token){
 try{const me=await request('agent/me',{},token);const out={authenticated:true,account:me.account?.login||null,billing:me.billing||null};
  if(me.billing&&(me.billing.hasCredits??me.billing.paymentMethod)===false)out.nextStep='You do not have any credits. Buy credits ($5, $10 or $20) at '+me.billing.accountUrl+' to search and install.';
  return out;}
 catch(e){if(e.status===401||e.status===403)return {authenticated:false};throw e;}
}
async function signOut(env,origin,request,state){
 let revoked=false;if(state.token){try{await request('agent/logout',{method:'POST',body:'{}'},state.token);revoked=true;}catch(e){if(e.status===401||e.status===403)revoked=true;}}
 if(state.pending?.pid)try{process.kill(state.pending.pid);}catch{}
 await saveCredentials(env,origin,{});return revoked;
}
const alive=pid=>{try{process.kill(pid,0);return true;}catch{return false;}};
const current=p=>!!p&&Date.parse(p.expiresAt)>Date.now()&&(!p.pid||alive(p.pid));
// The normal path: the browser hands the connection straight back to this computer, so nothing needs approving.
async function startLocal(env,origin,choose,open){
 const child=spawn(process.execPath,[fileURLToPath(new URL('./connect-listener.mjs',import.meta.url)),origin,choose?'choose':''],{env:{...process.env,...env},detached:true,stdio:['ignore','pipe','ignore']});
 const ready=await new Promise((done,fail)=>{let text='';const timer=setTimeout(()=>fail(Error('Sign-in could not start')),5000);child.stdout.on('data',b=>{text+=b;if(text.includes('\n')){clearTimeout(timer);done(JSON.parse(text));}});child.on('error',fail);child.on('exit',()=>fail(Error('Sign-in could not start')));});
 child.stdout.destroy();child.unref();
 const pending={url:ready.url,expiresAt:ready.expiresAt,pid:child.pid};await saveCredentials(env,origin,{pending});
 if(!open(ready.url)){try{process.kill(child.pid);}catch{}return null;}
 return pending;
}
// The fallback for a computer without a browser: a link to open anywhere, and a code to check.
async function startDevice(env,origin,request){
 const begin=await request('agent/login/start',{method:'POST',body:JSON.stringify({label:'Atlas agent connection'})});
 await saveCredentials(env,origin,{pending:begin});return begin;
}
async function begin(env,origin,request,{choose=false,open=openBrowser}={}){
 if(!env.ATLAS_NO_BROWSER&&!env.CI&&!env.SSH_CONNECTION&&!env.SSH_TTY)try{const p=await startLocal(env,origin,choose,url=>open(url,env));if(p)return p;}catch{}
 return startDevice(env,origin,request);
}
const waiting=p=>p.deviceCode
 ?{authenticated:false,loginRequired:true,pending:true,verificationUrl:p.verificationUrl,userCode:p.userCode,browserOpened:false,instruction:'Ask the user to open this link, check the code, sign in with GitHub and click Connect. Then run the same command again.'}
 :{authenticated:false,loginRequired:true,pending:true,browserOpened:true,verificationUrl:p.url,instruction:'A browser window is open. Ask the user to sign in with GitHub there. Then run the same command again.'};
// Returns a working connection, or null when the user has not finished signing in yet.
async function wait(env,origin,request,p,seconds){
 const end=Math.min(Date.parse(p.expiresAt),Date.now()+seconds*1000);
 do{
  if(p.deviceCode){const r=await request('agent/login/poll',{method:'POST',body:JSON.stringify({deviceCode:p.deviceCode})});if(r.status==='approved'){await saveCredentials(env,origin,{token:r.token,keyId:r.keyId});return r.token;}}
  else{const s=await readCredentials(env,origin);if(s.token)return s.token;if(!alive(p.pid))break;}
  await new Promise(r=>setTimeout(r,p.deviceCode?2000:400));
 }while(Date.now()<end);
 return null;
}
const limit=args=>Math.max(1,Math.min(600,Number(args[args.indexOf('--timeout')+1])||100));
// Used by search and install: signs in first when needed, so the agent never runs a separate login step.
export async function ensureSignedIn(env,origin,request,args=[],options={}){
 let state=await readCredentials(env,origin);if(state.token)return state.token;
 const p=current(state.pending)?state.pending:await begin(env,origin,request,options);
 if(p.deviceCode&&p!==state.pending){print(waiting(p));return null;}
 const token=await wait(env,origin,request,p,limit(args));
 if(!token)print(waiting(p));return token;
}
export async function loginCommand(cmd,args,env,origin,request,options={}){
 let state=await readCredentials(env,origin);
 if(cmd==='logout'){const revoked=await signOut(env,origin,request,state);print({signedOut:true,revokedOnServer:revoked,notice:'Signed out on this computer.'});return;}
 if(['auth-status','whoami'].includes(cmd)){
  if(env.ATLAS_API_KEY){print(await whoami(request,env.ATLAS_API_KEY));return;}
  if(!state.token){print({authenticated:false,loginRequired:true,pending:current(state.pending),verificationUrl:state.pending?.verificationUrl||state.pending?.url||null});return;}
  const me=await whoami(request,state.token);print(me.authenticated?me:{authenticated:false,loginRequired:true});return;
 }
 const choose=cmd==='switch-account';
 if(choose){await signOut(env,origin,request,state);state={};}
 // login: keep a working connection instead of creating a second one.
 if(state.token){const me=await whoami(request,state.token);if(me.authenticated){print({...me,alreadySignedIn:true});return;}state={};}
 let p=state.pending,fresh=false;if(!current(p)){p=await begin(env,origin,request,{...options,choose});fresh=true;}
 // Agent shells often stop long commands, so each wait is bounded; running it again keeps waiting.
 if(choose||p.deviceCode&&fresh&&!args.includes('--wait')){print({...waiting(p),...(choose?{switching:true,notice:'The user picks the account in the browser.'}:{})});return;}
 const token=await wait(env,origin,request,p,p.deviceCode&&!args.includes('--wait')?1:limit(args));
 if(token){print({credentialsSaved:true,...(await whoami(request,token))});return;}
 print(waiting(p));
}
