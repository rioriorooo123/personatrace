(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.PersonaTraceStore=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const DB_NAME='personatrace-v2',DB_VERSION=1,STORES=['cases','runs'];
async function db(){if(!indexedDB)throw Error('IndexedDB is unavailable in this browser.');return new Promise((resolve,reject)=>{const r=indexedDB.open(DB_NAME,DB_VERSION);r.onupgradeneeded=()=>{const database=r.result;for(const name of STORES)if(!database.objectStoreNames.contains(name))database.createObjectStore(name,{keyPath:'id'});};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
async function op(store,mode,cb){const d=await db();return new Promise((resolve,reject)=>{const tx=d.transaction(store,mode),obj=tx.objectStore(store);let result;const req=cb(obj);req.onsuccess=()=>{result=req.result;};tx.oncomplete=()=>{d.close();resolve(result);};tx.onerror=()=>{d.close();reject(tx.error);};});}
async function put(store,v){if(!STORES.includes(store))throw Error('Invalid store');return op(store,'readwrite',obj=>obj.put(v));}
async function all(store){if(!STORES.includes(store))throw Error('Invalid store');return op(store,'readonly',obj=>obj.getAll());}
async function remove(store,id){if(!STORES.includes(store))throw Error('Invalid store');return op(store,'readwrite',obj=>obj.delete(id));}
async function clear(){const d=await db();return new Promise((resolve,reject)=>{const tx=d.transaction(STORES,'readwrite');for(const s of STORES)tx.objectStore(s).clear();tx.oncomplete=()=>{d.close();resolve();};tx.onerror=()=>{d.close();reject(tx.error);};});}
return {put,all,remove,clear};
});
