(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.PersonaTraceStore=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const DB_NAME='personatrace-v2',DB_VERSION=2,STORES=['cases','runs','tombstones'];
async function db(){if(!indexedDB)throw Error('IndexedDB is unavailable in this browser.');return new Promise((resolve,reject)=>{const r=indexedDB.open(DB_NAME,DB_VERSION);r.onupgradeneeded=()=>{const database=r.result;for(const name of STORES)if(!database.objectStoreNames.contains(name))database.createObjectStore(name,{keyPath:'id'});};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
async function op(store,mode,cb){const d=await db();return new Promise((resolve,reject)=>{const tx=d.transaction(store,mode),obj=tx.objectStore(store);let result;const req=cb(obj);req.onsuccess=()=>{result=req.result;};tx.oncomplete=()=>{d.close();resolve(result);};tx.onerror=()=>{d.close();reject(tx.error);};});}
async function put(store,v){if(!STORES.includes(store))throw Error('Invalid store');return op(store,'readwrite',obj=>obj.put(v));}
async function all(store){if(!STORES.includes(store))throw Error('Invalid store');return op(store,'readonly',obj=>obj.getAll());}
async function get(store,id){if(!STORES.includes(store))throw Error('Invalid store');return op(store,'readonly',obj=>obj.get(id));}
async function remove(store,id){if(!STORES.includes(store))throw Error('Invalid store');return op(store,'readwrite',obj=>obj.delete(id));}
async function clear(){const d=await db();return new Promise((resolve,reject)=>{const tx=d.transaction(['cases','runs'],'readwrite');tx.objectStore('cases').clear();tx.objectStore('runs').clear();tx.oncomplete=()=>{d.close();resolve();};tx.onerror=()=>{d.close();reject(tx.error);};});}
async function tombstone(store,id){if(!['cases','runs'].includes(store)||!id)throw Error('Invalid tombstone');return put('tombstones',{id:store+':'+id,store,recordId:id,deletedAt:new Date().toISOString()});}
async function requestPersistence(){
 try{
  const storage=typeof navigator!=='undefined'?navigator.storage:null;
  if(!storage?.persist)return {supported:false,persisted:false};
  if(storage.persisted && await storage.persisted())return {supported:true,persisted:true};
  return {supported:true,persisted:!!await storage.persist()};
 }catch{return {supported:false,persisted:false};}
}
return {put,all,get,remove,clear,tombstone,requestPersistence};
});
