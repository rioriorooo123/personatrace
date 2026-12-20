(function(root, factory) {const api=factory();if(typeof module==='object' && module.exports)module.exports=api;else root.PersonaTraceImport=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
function roleOf(m){return String(m?.author?.role || m?.role || m?.speaker || '').toLowerCase();}
function contentOf(m){
 const c=m?.content??m?.message??m?.text??'';
 if(typeof c==='string')return c;
 if(Array.isArray(c))return c.filter(x=>typeof x==='string'||typeof x?.text==='string').map(x=>typeof x==='string'?x:x.text).join('\n');
 if(typeof c?.text==='string')return c.text;
 if(Array.isArray(c?.parts))return c.parts.filter(x=>typeof x==='string'||typeof x?.text==='string').map(x=>typeof x==='string'?x:x.text).join('\n');
 return '';
}
function normalizeMessage(m, conversation, idx){
 const role=roleOf(m);const text=contentOf(m).trim();if(!text)return null;
 const ts=m?.create_time??m?.timestamp??m?.created_at??null;
 let at=null;
 if(typeof ts==='number')at=new Date(ts < 1e11 ? ts*1000 : ts).toISOString();
 else if(typeof ts==='string' && !isNaN(Date.parse(ts)))at=new Date(ts).toISOString();
 return {id:String(m?.id??idx),role,text,conversation:conversation||'Imported conversation',at};
}
function parseConversationArray(arr,title='Imported conversation'){
 if(!Array.isArray(arr))throw new Error('Expected an array of messages.');
 return arr.map((x,i)=>normalizeMessage(x,title,i)).filter(Boolean);
}
function parseChatGPTConversation(conv){
 const mapping=conv?.mapping;
 if(!mapping || typeof mapping!=='object')throw new Error('ChatGPT conversation mapping is missing.');
 const values=Object.entries(mapping).map(([id,node])=>({id, parent:node?.parent, msg:node?.message})).filter(x=>x.msg);
 // Preserve root-to-leaf chronology via parent depths, then timestamps when provided.
 const nodes=new Map(values.map(x=>[x.id,x]));const memo=new Map();
 function depth(id,seen=new Set()){if(memo.has(id))return memo.get(id);const n=nodes.get(id);if(!n||!n.parent||seen.has(id))return 0;seen.add(id);const d=1+depth(n.parent,seen);memo.set(id,d);return d;}
 values.sort((a,b)=>depth(a.id)-depth(b.id));
 return values.map((node,i)=>normalizeMessage(node.msg,conv.title||'ChatGPT conversation',i)).filter(Boolean);
}
function parseHistory(text,filename='history.json'){
 let data;
 if(/\.jsonl$/i.test(filename)){data=text.split(/\r?\n/).filter(Boolean).map((s,i)=>{try{return JSON.parse(s);}catch{throw new Error(`Invalid JSONL on line ${i+1}`);}});}
 else {try{data=JSON.parse(text);}catch{throw new Error('Invalid JSON. Export a JSON or JSONL file, not a ZIP archive.');}}
 let messages=[];
 if(Array.isArray(data)){
   if(data.some(x=>x?.mapping))messages=data.flatMap(parseChatGPTConversation);
   else if(data.some(x=>Array.isArray(x?.messages)))messages=data.flatMap(x=>parseConversationArray(x.messages,x.title));
   else messages=parseConversationArray(data);
 }else if(data&&typeof data==='object'){
   if(data.mapping)messages=parseChatGPTConversation(data);
   else if(Array.isArray(data.messages))messages=parseConversationArray(data.messages,data.title);
   else if(Array.isArray(data.conversations))messages=data.conversations.flatMap(x=>x.mapping?parseChatGPTConversation(x):parseConversationArray(x.messages||[],x.title));
   else throw new Error('Unsupported history structure. Expected ChatGPT conversations.json or a generic messages array.');
 }else throw new Error('Unsupported history structure.');
 return messages.filter(x=>['assistant','user','system','developer','tool',''].includes(x.role)).slice(0,25000);
}
return {parseHistory,parseChatGPTConversation,parseConversationArray,contentOf};
});
