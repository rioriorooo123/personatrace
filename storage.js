(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.PersonaTraceStore=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const DB_NAME='personatrace-v2',DB_VERSION=3,STORES=['cases','runs','tombstones','caseVersions'];
const CASE_VERSION_LIMIT=5;
let dbPromise=null, dbHandle=null;

function storageError(err, fallback){
 const name=err?.name||'';
 if(name==='QuotaExceededError'||name==='NS_ERROR_DOM_QUOTA_REACHED'){
  const quota=Error('This browser is out of storage space. Export a backup, delete unused runs, or free site data, then try again.');
  quota.name='QuotaExceededError';
  quota.cause=err;
  return quota;
 }
 if(name==='AbortError'){
  const aborted=Error('The storage operation was aborted. Try again.');
  aborted.name='AbortError';
  return aborted;
 }
 return err instanceof Error?err:Error(fallback||'Storage operation failed.');
}

function closeDb(){
 if(dbHandle){try{dbHandle.close();}catch{} }
 dbHandle=null;
 dbPromise=null;
}

function openDb(){
 if(!indexedDB)return Promise.reject(Error('IndexedDB is unavailable in this browser.'));
 if(dbPromise)return dbPromise;
 dbPromise=new Promise((resolve,reject)=>{
  const req=indexedDB.open(DB_NAME,DB_VERSION);
  req.onupgradeneeded=()=>{
   const database=req.result;
   for(const name of STORES)if(!database.objectStoreNames.contains(name))database.createObjectStore(name,{keyPath:'id'});
  };
  req.onsuccess=()=>{
   dbHandle=req.result;
   dbHandle.onversionchange=()=>{closeDb();};
   dbHandle.onclose=()=>{dbHandle=null;dbPromise=null;};
   resolve(dbHandle);
  };
  req.onerror=()=>{dbPromise=null;reject(storageError(req.error,'Unable to open IndexedDB.'));};
  req.onblocked=()=>{dbPromise=null;reject(Error('PersonaTrace storage is blocked by another open tab. Close other PersonaTrace tabs and reload.'));};
 });
 return dbPromise;
}

async function withTx(stores, mode, fn){
 const d=await openDb();
 return new Promise((resolve,reject)=>{
  let tx;
  try{tx=d.transaction(stores,mode);}
  catch(err){reject(storageError(err));return;}
  let result;
  tx.oncomplete=()=>resolve(result);
  tx.onerror=()=>reject(storageError(tx.error,'Storage transaction failed.'));
  tx.onabort=()=>reject(storageError(tx.error||Object.assign(Error('aborted'),{name:'AbortError'}),'Storage transaction was aborted.'));
  Promise.resolve().then(()=>fn(tx)).then(value=>{result=value;}).catch(err=>{
   try{tx.abort();}catch{}
   reject(storageError(err));
  });
 });
}

function requestToPromise(req){
 return new Promise((resolve,reject)=>{
  req.onsuccess=()=>resolve(req.result);
  req.onerror=()=>reject(storageError(req.error));
 });
}

function currentRevision(record){
 const n=Number(record?.revision);
 return Number.isInteger(n)&&n>0?n:0;
}

async function put(store, value, options={}){
 if(!STORES.includes(store))throw Error('Invalid store');
 if(!value||typeof value.id!=='string'||!value.id)throw Error('Record id is required.');
 return withTx(store==='cases'?['cases','caseVersions']:[store],'readwrite', async tx=>{
  const obj=tx.objectStore(store);
  const existing=await requestToPromise(obj.get(value.id));
  if(options.expectedRevision!=null){
   const actual=currentRevision(existing);
   if(actual!==Number(options.expectedRevision)){
    const conflict=Error('This record was changed in another tab. Reload the saved data and try again.');
    conflict.name='RevisionConflictError';
    conflict.actualRevision=actual;
    throw conflict;
   }
  }
  const next={...value, revision: currentRevision(existing)+1};
  if(store==='cases'&&existing){
   const versions=tx.objectStore('caseVersions');
   await requestToPromise(versions.put({
    id: existing.id+':'+currentRevision(existing)+':'+ (existing.updatedAt||''),
    caseId: existing.id,
    revision: currentRevision(existing),
    savedAt: existing.updatedAt||new Date().toISOString(),
    data: existing.data
   }));
   const all=await requestToPromise(versions.getAll());
   const mine=all.filter(item=>item.caseId===existing.id).sort((a,b)=>String(b.savedAt).localeCompare(String(a.savedAt)));
   for(const extra of mine.slice(CASE_VERSION_LIMIT)) await requestToPromise(versions.delete(extra.id));
  }
  await requestToPromise(obj.put(next));
  return next;
 });
}

async function all(store){
 if(!STORES.includes(store))throw Error('Invalid store');
 return withTx(store,'readonly', tx=>requestToPromise(tx.objectStore(store).getAll()));
}
async function get(store,id){
 if(!STORES.includes(store))throw Error('Invalid store');
 return withTx(store,'readonly', tx=>requestToPromise(tx.objectStore(store).get(id)));
}
async function remove(store,id){
 if(!STORES.includes(store))throw Error('Invalid store');
 return withTx(store,'readwrite', tx=>requestToPromise(tx.objectStore(store).delete(id)));
}
async function versionsFor(caseId){
 const rows=await all('caseVersions');
 return rows.filter(item=>item.caseId===caseId).sort((a,b)=>String(b.savedAt).localeCompare(String(a.savedAt))).slice(0,CASE_VERSION_LIMIT);
}
async function clear(options={}){
 const stores=options.includeTombstones?['cases','runs','tombstones','caseVersions']:['cases','runs','caseVersions'];
 return withTx(stores,'readwrite', async tx=>{
  for(const name of stores) await requestToPromise(tx.objectStore(name).clear());
 });
}
async function tombstone(store,id){
 if(!['cases','runs'].includes(store)||!id)throw Error('Invalid tombstone');
 return put('tombstones',{id:store+':'+id,store,recordId:id,deletedAt:new Date().toISOString()});
}
async function requestPersistence(){
 try{
  const storage=typeof navigator!=='undefined'?navigator.storage:null;
  if(!storage?.persist)return {supported:false,persisted:false};
  if(storage.persisted && await storage.persisted())return {supported:true,persisted:true};
  return {supported:true,persisted:!!await storage.persist()};
 }catch{return {supported:false,persisted:false};}
}
return {put,all,get,remove,clear,tombstone,requestPersistence,versionsFor,storageError,CASE_VERSION_LIMIT,closeDb};
});
