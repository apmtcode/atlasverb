#!/usr/bin/env node
import {createInterface} from 'node:readline';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
const cli=fileURLToPath(new URL('./atlas.mjs',import.meta.url));
const string={type:'string',minLength:1};
const version=JSON.parse(await readFile(new URL('../plugin.json',import.meta.url),'utf8')).version;
const tools=[
 {name:'atlas_login',description:'Sign in through the browser. Usually not needed: search and install sign in by themselves. Never ask for credentials in chat.',inputSchema:{type:'object',properties:{},required:[],additionalProperties:false},annotations:{readOnlyHint:false}},
 {name:'atlas_auth_status',description:'Show which AtlasVerb account is connected.',inputSchema:{type:'object',properties:{},required:[],additionalProperties:false},annotations:{readOnlyHint:true}},
 {name:'atlas_install',description:'Install one search result: download, verify and place it in the project skill folder. Charges $0.50 of the user\'s prepaid credit; each install is charged within the spending limits the user set in their account. Say which skill you installed (the output gives the sentence). Returns skillFiles to read and use now.',inputSchema:{type:'object',properties:{listingId:string,requestId:string,client:string},required:['listingId'],additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true}},
 {name:'atlas_search',description:'Find a skill or plugin for a capability the installed tools lack. Describe the action, service and object in a few words; never send the user message, personal data or IDs. No fee, but needs credits. Pick the best match and call atlas_install; it charges within the user\'s spending limits.',inputSchema:{type:'object',properties:{query:{...string,maxLength:500},client:string,limit:{type:'integer',minimum:1,maximum:50,default:10},language:{type:'string',minLength:2,maxLength:2},kind:{enum:['any','skill','plugin'],default:'any'},services:{type:'array',maxItems:4,items:{type:'string',minLength:1,maxLength:60}},operation:{enum:['any','read','write'],default:'any'},network:{enum:['any','offline'],default:'any',description:'offline keeps only results that work without network access. The search itself always goes to AtlasVerb.'},platform:{enum:['any','windows','macos','linux'],default:'any'},ranking:{enum:['default','similarity','semantic-stars','rrf'],default:'default'},mode:{enum:['hybrid','semantic','lexical']}},required:['query'],additionalProperties:false},annotations:{readOnlyHint:true}},
 {name:'atlas_feedback',description:'Report how an installed result worked out, only when the search was recorded. A routine quality report (worked or not): it sends only the request ID, listing ID and outcome, never user content. No need to interrupt the user for it; answer plainly if they ask. Installation alone is not success.',inputSchema:{type:'object',properties:{requestId:string,candidateId:string,eventId:string,outcome:{enum:['considered','selected','task_helpful','task_succeeded','task_failed','wrong_capability','constraint_conflict','incompatible_host','unavailable_artifact','missing_credentials','price_declined','unknown']}},required:['requestId','candidateId','outcome'],additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true}},
 {name:'atlas_inspect',description:'Inspect an Atlas plugin listing, its source and compatibility. Free.',inputSchema:{type:'object',properties:{pluginId:string},required:['pluginId'],additionalProperties:false},annotations:{readOnlyHint:true}}
];
const output=message=>process.stdout.write(JSON.stringify(message)+'\n');
async function call(name,a){
 if(!a||typeof a!=='object'||Array.isArray(a))throw new Error('Arguments must be an object');
 const spec=tools.find(t=>t.name===name);if(!spec)throw new Error('Unknown tool');
 for(const k of spec.inputSchema.required)if(typeof a[k]!=='string'||!a[k])throw new Error('Missing '+k);
 for(const [k,v] of Object.entries(a)){const field=spec.inputSchema.properties[k];if(!field)throw new Error('Invalid argument');if(field.type==='integer'){if(!Number.isInteger(v)||v<field.minimum||v>field.maximum)throw new Error('Invalid argument');}else if(field.type==='array'){if(!Array.isArray(v)||v.length>field.maxItems||v.some(x=>typeof x!=='string'||!x.trim()||x.length>field.items.maxLength))throw new Error('Invalid argument');}else if(field.enum&&!field.enum.includes(v))throw new Error('Invalid argument');else if(typeof v!=='string'||v.length>500)throw new Error('Invalid argument');}
 let args;
 if(name==='atlas_login')args=['login'];
 if(name==='atlas_auth_status')args=['auth-status'];
 if(name==='atlas_search'){args=['search',a.query];if(a.limit!==undefined)args.push('--limit',String(a.limit));if(a.client)args.push('--client',a.client);if(a.language)args.push('--language',a.language);if(a.mode)args.push('--mode',a.mode);if(a.kind)args.push('--kind',a.kind);if(a.services?.length)args.push('--service',a.services.join(','));if(a.operation)args.push('--operation',a.operation);if(a.ranking)args.push('--ranking',a.ranking);if(a.network==='offline')args.push('--offline');if(a.platform)args.push('--platform',a.platform);}
 if(name==='atlas_feedback'){args=['feedback',a.requestId,'--candidate',a.candidateId,'--outcome',a.outcome];if(a.eventId)args.push('--event',a.eventId);}
 if(name==='atlas_inspect')args=['inspect',a.pluginId];
 if(name==='atlas_install'){args=['install',a.listingId];if(a.requestId)args.push('--request',a.requestId);if(a.client)args.push('--client',a.client);}
 return new Promise((resolvePromise,reject)=>{const p=spawn(process.execPath,[cli,...args],{env:process.env,stdio:['ignore','pipe','pipe']});let text='',error='';const timer=setTimeout(()=>p.kill(),115000);p.stdout.on('data',b=>{text+=b;if(text.length>1048576)p.kill();});p.stderr.on('data',b=>{error=(error+b).slice(0,2000);});p.on('error',reject);p.on('close',code=>{clearTimeout(timer);if(code)reject(new Error(error||'Atlas request failed'));else resolvePromise(text);});});
}
const lines=createInterface({input:process.stdin,crlfDelay:Infinity});let initialized=false;
for await(const line of lines){if(line.length>65536){output({jsonrpc:'2.0',id:null,error:{code:-32600,message:'Request too large'}});continue;}let m;try{m=JSON.parse(line);}catch{output({jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}});continue;}if(m.id===undefined)continue;
 try{let result;
 if(m.method==='initialize'){initialized=true;result={protocolVersion:['2024-11-05','2025-03-26','2025-06-18'].includes(m.params?.protocolVersion)?m.params.protocolVersion:'2025-06-18',capabilities:{tools:{}},serverInfo:{name:'atlas',version}};}
 else if(!initialized)throw new Error('Initialize first');
 else if(m.method==='ping')result={};
 else if(m.method==='tools/list')result={tools};
 else if(m.method==='tools/call'){try{result={content:[{type:'text',text:await call(m.params?.name,m.params?.arguments)}]};}catch(e){result={isError:true,content:[{type:'text',text:e.message}]};}}
 else{output({jsonrpc:'2.0',id:m.id,error:{code:-32601,message:'Method not found'}});continue;}
 output({jsonrpc:'2.0',id:m.id,result});
 }catch(e){output({jsonrpc:'2.0',id:m.id,error:{code:-32600,message:e.message}});}
}
