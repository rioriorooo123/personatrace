(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.PersonaTraceSync=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const APP='personatrace';
const ITERATIONS=600000;
const enc=new TextEncoder(), dec=new TextDecoder();
const SETTINGS_KEY='personatrace.sync.settings';
const TOKEN_KEY='personatrace.sync.token';

function to64(bytes){let binary='';for(const x of bytes)binary+=String.fromCharCode(x);return btoa(binary);}
function from64(s){if(typeof s!=='string'||s.length>30000000)throw Error('Invalid encoded data');return Uint8Array.from(atob(s),c=>c.charCodeAt(0));}
function bytesToB64(buf){return to64(buf instanceof Uint8Array?buf:new Uint8Array(buf));}

function normalizeServerUrl(value){
 const raw=String(value||'').trim();
 if(!raw)throw Error('Enter the PersonaTrace sync server URL. There is no default server.');
 let u;try{u=new URL(raw);}catch{throw Error('Enter a valid sync server URL.');}
 if(u.username||u.password||u.hash)throw Error('Sync URL cannot include credentials or fragments.');
 if(u.protocol!=='https:' && !(u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname)))throw Error('Use HTTPS for the sync server, or HTTP on localhost only.');
 return u.origin;
}

function validateUsername(username){
 const value=String(username||'').trim();
 if(!/^[a-zA-Z0-9._-]{3,32}$/.test(value))throw Error('Username must be 3–32 letters, numbers, dots, underscores, or hyphens.');
 return value;
}

function randomBytes(n){return crypto.getRandomValues(new Uint8Array(n));}

async function pbkdf2Bits(passphrase,salt,iterations){
 if(typeof passphrase!=='string'||passphrase.length<10)throw Error('Use a passphrase of at least 10 characters.');
 if(!crypto?.subtle)throw Error('Web Crypto unavailable. Open the app over HTTPS.');
 const base=await crypto.subtle.importKey('raw',enc.encode(passphrase),'PBKDF2',false,['deriveBits']);
 return new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt,iterations,hash:'SHA-256'},base,256));
}

async function deriveEncKey(passphrase,salt,iterations){
 const base=await crypto.subtle.importKey('raw',enc.encode(passphrase),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}

async function deriveAccountKeys(passphrase,authSaltB64,encSaltB64,iterations=ITERATIONS){
 const authSalt=from64(authSaltB64), encSalt=from64(encSaltB64);
 if(authSalt.length!==16||encSalt.length!==16)throw Error('Invalid account salts.');
 if(authSaltB64===encSaltB64)throw Error('Account salts must be distinct.');
 const authVerifier=await pbkdf2Bits(passphrase,authSalt,iterations);
 const encKey=await deriveEncKey(passphrase,encSalt,iterations);
 return {authVerifier,authVerifierB64:bytesToB64(authVerifier),encKey,iterations};
}

function aadFor(recordId){return enc.encode(APP+'-sync-v1|'+recordId);}

async function encryptPayload(encKey,recordId,value){
 const iv=randomBytes(12);
 const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aadFor(recordId)},encKey,enc.encode(JSON.stringify(value)));
 return JSON.stringify({v:1,app:APP,alg:'AES-256-GCM',iv:to64(iv),ciphertext:to64(new Uint8Array(ciphertext))});
}

async function decryptPayload(encKey,recordId,envelopeText){
 let box;try{box=JSON.parse(envelopeText);}catch{throw Error('Synced record is not valid ciphertext.');}
 if(box?.v!==1||box.app!==APP||box.alg!=='AES-256-GCM')throw Error('Unsupported synced record.');
 try{
  const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:from64(box.iv),additionalData:aadFor(recordId)},encKey,from64(box.ciphertext));
  return JSON.parse(dec.decode(data));
 }catch{throw Error('Unable to decrypt synced data. Check the passphrase.');}
}

function utf8Size(text){return enc.encode(text).length;}

function splitPlaintext(text,maxChunkBytes){
 const bytes=enc.encode(text);
 if(bytes.length<=maxChunkBytes)return [text];
 const chunks=[];
 for(let i=0;i<bytes.length;i+=maxChunkBytes)chunks.push(dec.decode(bytes.slice(i,i+maxChunkBytes)));
 return chunks;
}

function recordStamp(item){return Date.parse(item?.updatedAt||item?.createdAt||0)||0;}

function mergeByIdPreferNewer(local,remote,mergeById){
 const merge=mergeById||((a,b)=>[...new Map([...(a||[]),...(b||[])].map(item=>[item.id,item])).values()]);
 const localMap=new Map((local||[]).map(item=>[item.id,item]));
 const winners=[];
 for(const item of remote||[]){
  const prev=localMap.get(item.id);
  if(!prev||recordStamp(item)>=recordStamp(prev)){localMap.delete(item.id);winners.push(item);}
 }
 return merge([...localMap.values()],winners);
}

function payloadKey(item){
 try{return JSON.stringify(item?.data??item);}catch{return String(item?.id||'');}
}

function conflictCopyId(id){
 const suffix='-conflict-'+Date.now().toString(36)+'-'+Math.random().toString(16).slice(2,8);
 return String(id||'item').slice(0,Math.max(1,180-suffix.length))+suffix;
}

function mergeKeepingConflicts(local,remote,kind){
 const localMap=new Map((local||[]).map(item=>[item.id,item]));
 const records=[], copies=[];
 const seen=new Set();
 for(const item of remote||[]){
  if(!item?.id)continue;
  seen.add(item.id);
  const prev=localMap.get(item.id);
  if(!prev){records.push(item);continue;}
  if(payloadKey(prev)===payloadKey(item)){
   records.push(recordStamp(item)>=recordStamp(prev)?item:prev);
   continue;
  }
  const remoteNewer=recordStamp(item)>=recordStamp(prev);
  const winner=remoteNewer?item:prev;
  const loser=remoteNewer?prev:item;
  records.push(winner);
  const copy={...loser,id:conflictCopyId(loser.id),conflictOf:loser.id,data:{...(loser.data||{})}};
  const label=kind==='runs'?(copy.data.caseName||'Unnamed scenario'):(copy.data.caseName||'Unnamed scenario');
  copy.data.caseName=label.includes('(conflicted copy)')?label:label+' (conflicted copy)';
  copies.push(copy);
 }
 for(const item of local||[]) if(!seen.has(item.id)) records.push(item);
 return {records:[...records,...copies], copies};
}

function friendlyNetworkError(err){
 const message=String(err?.message||err||'');
 if(err?.name==='TypeError'||/failed to fetch|load failed|networkerror|network request failed/i.test(message)){
  return Error("Can't reach the sync server, check the address or your connection");
 }
 return err instanceof Error?err:Error(message||'Sync request failed.');
}

async function checkServerHealth(serverUrl,fetcher=fetch){
 const url=normalizeServerUrl(serverUrl);
 let response;
 try{
  response=await fetcher(url+'/health',{method:'GET',credentials:'omit',redirect:'error'});
 }catch(err){
  throw friendlyNetworkError(err);
 }
 if(!response.ok)throw Error('The sync server did not answer the health check. Check the address.');
 let json=null;
 try{json=await response.json();}catch{json=null;}
 if(!json||json.ok!==true)throw Error('That address did not look like a PersonaTrace sync server.');
 return url;
}

function logicalId(kind,id){return kind+':'+id;}
function chunkId(base,index){return base+'#'+index;}
function isChunkId(id){return /#\d+$/.test(id);}

function memoryStorage(){
 const map=new Map();
 return {getItem:k=>map.has(k)?map.get(k):null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)};
}

function createSessionStore({local=typeof localStorage!=='undefined'?localStorage:memoryStorage(),session=typeof sessionStorage!=='undefined'?sessionStorage:memoryStorage()}={}){
 return {
  saveToken(token,persist){
   session.setItem(TOKEN_KEY,token);
   if(persist)local.setItem(TOKEN_KEY,token);else local.removeItem(TOKEN_KEY);
  },
  loadToken(){return local.getItem(TOKEN_KEY)||session.getItem(TOKEN_KEY)||'';},
  clearToken(){local.removeItem(TOKEN_KEY);session.removeItem(TOKEN_KEY);},
  saveSettings(settings){local.setItem(SETTINGS_KEY,JSON.stringify(settings||{}));},
  loadSettings(){try{return JSON.parse(local.getItem(SETTINGS_KEY)||'{}')||{};}catch{return {};}}
 };
}

async function request(serverUrl,path, {method='GET',token,body,fetcher=fetch}={}){
 const headers={'Content-Type':'application/json'};
 if(token)headers.Authorization='Bearer '+token;
 let response;
 try{
  response=await fetcher(serverUrl+path,{method,headers,body:body==null?undefined:JSON.stringify(body),credentials:'omit',redirect:'error'});
 }catch(err){
  throw friendlyNetworkError(err);
 }
 let json=null;
 try{json=await response.json();}catch{json=null;}
 if(!response.ok){
  const err=Error(json?.error||`Sync request failed (HTTP ${response.status}).`);
  err.status=response.status;
  err.revision=json?.revision;
  throw err;
 }
 return json;
}

async function fetchConfig(serverUrl,fetcher){
 return request(serverUrl,'/v1/config',{fetcher});
}

async function fetchParams(serverUrl,username,fetcher){
 return request(serverUrl,'/v1/account/params?username='+encodeURIComponent(username),{fetcher});
}

async function signUp({serverUrl,username,passphrase,fetcher=fetch}){
 const name=validateUsername(username);
 const url=normalizeServerUrl(serverUrl);
 const config=await fetchConfig(url,fetcher);
 const iterations=config.iterations||ITERATIONS;
 let authSalt=randomBytes(16), encSalt=randomBytes(16);
 while(bytesToB64(authSalt)===bytesToB64(encSalt))encSalt=randomBytes(16);
 const keys=await deriveAccountKeys(passphrase,bytesToB64(authSalt),bytesToB64(encSalt),iterations);
 const result=await request(url,'/v1/signup',{method:'POST',fetcher,body:{username:name,authSalt:bytesToB64(authSalt),encSalt:bytesToB64(encSalt),authVerifier:keys.authVerifierB64}});
 return {...result,encKey:keys.encKey,serverUrl:url,iterations,maxRecordBytes:config.maxRecordBytes};
}

async function signIn({serverUrl,username,passphrase,fetcher=fetch}){
 const name=validateUsername(username);
 const url=normalizeServerUrl(serverUrl);
 const params=await fetchParams(url,name,fetcher);
 const keys=await deriveAccountKeys(passphrase,params.authSalt,params.encSalt,params.iterations||ITERATIONS);
 const result=await request(url,'/v1/signin',{method:'POST',fetcher,body:{username:name,authVerifier:keys.authVerifierB64}});
 const config=await fetchConfig(url,fetcher);
 return {...result,encKey:keys.encKey,serverUrl:url,iterations:params.iterations||ITERATIONS,maxRecordBytes:config.maxRecordBytes};
}

async function signOut({serverUrl,token,fetcher=fetch}){
 if(!token)return {ok:true};
 try{return await request(normalizeServerUrl(serverUrl),'/v1/signout',{method:'POST',token,fetcher,body:{}});}
 catch(err){if(err.status===401)return {ok:true};throw err;}
}

async function deleteAccount({serverUrl,token,fetcher=fetch}){
 return request(normalizeServerUrl(serverUrl),'/v1/account',{method:'DELETE',token,fetcher});
}

async function listRecords(serverUrl,token,fetcher){
 const json=await request(serverUrl,'/v1/records',{token,fetcher});
 return json.records||[];
}

async function getRecord(serverUrl,token,id,fetcher){
 return request(serverUrl,'/v1/records/'+encodeURIComponent(id),{token,fetcher});
}

async function putRecord(serverUrl,token,id,revision,ciphertext,fetcher){
 return request(serverUrl,'/v1/records/'+encodeURIComponent(id),{method:'PUT',token,fetcher,body:{revision,ciphertext}});
}

async function deleteRecord(serverUrl,token,id,revision,fetcher){
 return request(serverUrl,'/v1/records/'+encodeURIComponent(id),{method:'DELETE',token,fetcher,body:revision==null?{}:{revision}});
}

async function encodeRecord(encKey,id,value,maxRecordBytes){
 const envelope=await encryptPayload(encKey,id,value);
 if(utf8Size(envelope)<=maxRecordBytes)return [{id,ciphertext:envelope}];
 const plain=JSON.stringify(value);
 let maxChunk=Math.max(64,Math.floor(maxRecordBytes/4));
 for(let attempt=0;attempt<8;attempt++){
  const parts=splitPlaintext(plain,maxChunk);
  const out=[];
  const header=await encryptPayload(encKey,id,{format:'personatrace-sync-chunks',count:parts.length});
  if(utf8Size(header)>maxRecordBytes)throw Error('Encrypted record header exceeds the server size limit.');
  out.push({id,ciphertext:header});
  let overflow=false;
  for(let i=0;i<parts.length;i++){
   const cid=chunkId(id,i);
   const chunk=await encryptPayload(encKey,cid,{format:'personatrace-sync-chunk',index:i,text:parts[i]});
   if(utf8Size(chunk)>maxRecordBytes){overflow=true;break;}
   out.push({id:cid,ciphertext:chunk});
  }
  if(!overflow)return out;
  maxChunk=Math.max(32,Math.floor(maxChunk/2));
 }
 throw Error('Unable to chunk a record within the server size limit.');
}

async function decodeLogicalRecord(encKey,id,recordsById){
 const header=recordsById.get(id);
 if(!header)return null;
 const payload=await decryptPayload(encKey,id,header.ciphertext);
 if(payload?.format==='personatrace-sync-chunks'){
  const parts=[];
  for(let i=0;i<payload.count;i++){
   const cid=chunkId(id,i);
   const chunkRec=recordsById.get(cid);
   if(!chunkRec)throw Error('Synced record is missing a chunk.');
   const chunk=await decryptPayload(encKey,cid,chunkRec.ciphertext);
   parts.push(chunk.text);
  }
  return JSON.parse(parts.join(''));
 }
 return payload;
}

async function pullAll({serverUrl,token,encKey,fetcher=fetch}){
 const listed=await listRecords(serverUrl,token,fetcher);
 const recordsById=new Map();
 for(const item of listed){
  const rec=await getRecord(serverUrl,token,item.id,fetcher);
  recordsById.set(rec.id,{...rec,revision:item.revision});
 }
 const cases=[], runs=[], tombstones=[];
 for(const item of listed){
  if(isChunkId(item.id))continue;
  const payload=await decodeLogicalRecord(encKey,item.id,recordsById);
  if(!payload||typeof payload!=='object')continue;
  if(payload.format==='personatrace-tombstone')tombstones.push(payload);
  else if(item.id.startsWith('case:')&&payload.id)cases.push(payload);
  else if(item.id.startsWith('run:')&&payload.id)runs.push(payload);
 }
 return {cases,runs,tombstones,listed,recordsById};
}

async function pushSnapshot({serverUrl,token,encKey,cases,runs,tombstones,maxRecordBytes,fetcher=fetch}){
 const listed=await listRecords(serverUrl,token,fetcher);
 const revisions=new Map(listed.map(item=>[item.id,item.revision]));
 const desired=new Map();
 async function add(id,value){
  const encoded=await encodeRecord(encKey,id,value,maxRecordBytes);
  for(const item of encoded)desired.set(item.id,item.ciphertext);
 }
 for(const item of cases||[])await add(logicalId('case',item.id),item);
 for(const item of runs||[])await add(logicalId('run',item.id),item);
 for(const item of tombstones||[])await add('tomb:'+item.store+':'+item.id,{format:'personatrace-tombstone',store:item.store,id:item.id,deletedAt:item.deletedAt});
 for(const [id,ciphertext] of desired){
  const current=revisions.has(id)?revisions.get(id):0;
  try{await putRecord(serverUrl,token,id,current,ciphertext,fetcher);}
  catch(err){
   if(err.status===409)throw err;
   throw err;
  }
 }
 for(const item of listed){
  if(!desired.has(item.id)){
   try{await deleteRecord(serverUrl,token,item.id,item.revision,fetcher);}
   catch(err){if(err.status!==404&&err.status!==409)throw err;if(err.status===409)throw err;}
  }
 }
 return {pushed:desired.size};
}

async function changePassphrase({serverUrl,token,username,oldPassphrase,newPassphrase,fetcher=fetch}){
 const url=normalizeServerUrl(serverUrl);
 const params=await fetchParams(url,validateUsername(username),fetcher);
 const oldKeys=await deriveAccountKeys(oldPassphrase,params.authSalt,params.encSalt,params.iterations||ITERATIONS);
 const pulled=await pullAll({serverUrl:url,token,encKey:oldKeys.encKey,fetcher});
 const config=await fetchConfig(url,fetcher);
 let authSalt=randomBytes(16), encSalt=randomBytes(16);
 while(bytesToB64(authSalt)===bytesToB64(encSalt))encSalt=randomBytes(16);
 const newKeys=await deriveAccountKeys(newPassphrase,bytesToB64(authSalt),bytesToB64(encSalt),params.iterations||ITERATIONS);
 const records=[];
 async function add(id,value){
  const encoded=await encodeRecord(newKeys.encKey,id,value,config.maxRecordBytes);
  for(const item of encoded)records.push({id:item.id,ciphertext:item.ciphertext});
 }
 for(const item of pulled.cases)await add(logicalId('case',item.id),item);
 for(const item of pulled.runs)await add(logicalId('run',item.id),item);
 for(const item of pulled.tombstones)await add('tomb:'+item.store+':'+item.id,item);
 await request(url,'/v1/account/passphrase',{method:'POST',token,fetcher,body:{
  authVerifier:oldKeys.authVerifierB64,
  newAuthSalt:bytesToB64(authSalt),
  newEncSalt:bytesToB64(encSalt),
  newAuthVerifier:newKeys.authVerifierB64,
  records
 }});
 return {encKey:newKeys.encKey,authSalt:bytesToB64(authSalt),encSalt:bytesToB64(encSalt)};
}

async function syncOnce(ctx){
 const pulled=await pullAll(ctx);
 return pulled;
}

return {
 APP,ITERATIONS,normalizeServerUrl,validateUsername,deriveAccountKeys,encryptPayload,decryptPayload,
 splitPlaintext,mergeByIdPreferNewer,mergeKeepingConflicts,friendlyNetworkError,checkServerHealth,createSessionStore,signUp,signIn,signOut,deleteAccount,
 pullAll,pushSnapshot,changePassphrase,syncOnce,encodeRecord,logicalId,fetchConfig
};
});
