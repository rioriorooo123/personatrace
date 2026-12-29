(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.PersonaTraceSemantic=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const TRANSFORMERS_VERSION='3.8.1';
const TRANSFORMERS_URL='https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js';
const TRANSFORMERS_SRI='sha384-sOua6i337lNLWtuIG44PBf5JXIvhoicFClCcI4XHDe/eHW3dwhQ3Y6t6wQjfRrkT';
const MODEL_ID='Xenova/all-MiniLM-L6-v2';
const MODEL_REVISION='751bff37182d3f1213fa05d7196b954e230abad9';
const MAX_TOKENS=512;
let worker=null, nextId=1;
const pending=new Map();

function cosine(a,b){if(!a||!b||a.length!==b.length||!a.length)throw Error('Invalid embeddings');let dot=0,aa=0,bb=0;for(let i=0;i<a.length;i++){dot+=a[i]*b[i];aa+=a[i]*a[i];bb+=b[i]*b[i];}return aa&&bb?dot/Math.sqrt(aa*bb):0;}

function describeCoverage(info){
 if(!info)return '';
 const parts=[`${info.tokens} tokens`];
 if(info.chunks>1)parts.push(`${info.chunks} chunks of up to ${info.maxTokens} tokens`);
 if(info.truncatedTokens)parts.push(`${info.truncatedTokens} tokens truncated`);
 else parts.push('no tokens truncated');
 return parts.join(', ');
}

function ensureWorker(){
 if(typeof Worker!=='function')throw Error('This browser cannot run the embedding worker.');
 if(worker)return worker;
 worker=new Worker('semantic-worker.js?v=0.4.0',{type:'module'});
 worker.onmessage=event=>{
  const msg=event.data||{};
  const wait=pending.get(msg.id);
  if(!wait)return;
  pending.delete(msg.id);
  if(msg.ok)wait.resolve(msg);
  else wait.reject(Error(msg.error||'Embedding worker failed.'));
 };
 worker.onerror=event=>{
  const err=Error(event?.message||'Embedding worker failed.');
  for(const wait of pending.values())wait.reject(err);
  pending.clear();
  worker=null;
 };
 return worker;
}

function request(payload){
 const w=ensureWorker();
 const id=nextId++;
 return new Promise((resolve,reject)=>{
  pending.set(id,{resolve,reject});
  w.postMessage({id,...payload});
 });
}

async function similarity(a,b){
 const result=await request({type:'similarity',baseline:String(a),candidate:String(b)});
 return result;
}

async function clearCache(){
 if(worker){
  try{await request({type:'clear'});}catch{}
  worker.terminate();
  worker=null;
 }
 if(typeof caches!=='undefined'){
  const keys=await caches.keys();
  await Promise.all(keys.filter(key=>/transformers|huggingface|onnx/i.test(key)).map(key=>caches.delete(key)));
 }
}

return {cosine,similarity,clearCache,describeCoverage,TRANSFORMERS_VERSION,TRANSFORMERS_URL,TRANSFORMERS_SRI,MODEL_ID,MODEL_REVISION,MAX_TOKENS};
});
