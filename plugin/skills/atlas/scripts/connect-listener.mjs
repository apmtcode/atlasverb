// Waits on this computer for the browser to hand back a one-time sign-in code, then saves the connection.
// It runs in the background for up to ten minutes, so signing in slowly still works after the command ends.
import {createServer} from 'node:http';
import {randomBytes,createHash,timingSafeEqual} from 'node:crypto';
import {saveCredentials,readCredentials} from './auth.mjs';
const origin=process.argv[2],choose=process.argv[3]==='choose';
const secret=()=>randomBytes(32).toString('base64url'),verifier=secret(),state=secret(),challenge=createHash('sha256').update(verifier).digest('base64url');
const same=(a,b)=>{const x=Buffer.from(String(a)),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);};
const server=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://127.0.0.1'),code=url.searchParams.get('grant');
 // Only the page opened by this process knows the state, and only this process can redeem the code.
 if(req.method!=='GET'||url.pathname!=='/connected'||!same(url.searchParams.get('state')||'',state)||!/^[-_A-Za-z0-9]{43}$/.test(code||'')){res.writeHead(404).end();return;}
 try{
  const r=await fetch(origin+'/api/v1/agent/login/exchange',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({grant:code,verifier}),signal:AbortSignal.timeout(20000),redirect:'error'}),b=await r.json();
  if(!r.ok||!b.token)throw new Error();
  await saveCredentials(process.env,origin,{token:b.token,keyId:b.keyId});
  res.writeHead(302,{Location:origin+'/connect.html?connected=1','Cache-Control':'no-store'}).end();
  server.close();setTimeout(()=>process.exit(0),500);
 }catch{res.writeHead(302,{Location:origin+'/connect.html?connected=0'}).end();}
});
server.listen(0,'127.0.0.1',()=>{
 const p=new URLSearchParams({port:String(server.address().port),challenge,state});if(choose)p.set('choose','1');
 process.stdout.write(JSON.stringify({url:origin+'/connect.html?'+p,expiresAt:new Date(Date.now()+600000).toISOString()})+'\n');
});
setTimeout(async()=>{const s=await readCredentials(process.env,origin).catch(()=>({}));if(s.pending?.pid===process.pid)await saveCredentials(process.env,origin,{});process.exit(0);},600000);
