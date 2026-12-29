(function(root, factory) {const api=factory();if(typeof module==='object' && module.exports)module.exports=api;else root.PersonaTraceImport=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const MESSAGE_LIMIT=25000;
function roleOf(m){
 const raw=String(m?.author?.role || m?.role || m?.speaker || m?.sender || '').toLowerCase();
 if(raw==='human'||raw==='user')return 'user';
 if(raw==='model'||raw==='assistant'||raw==='bot')return 'assistant';
 return raw;
}
function contentOf(m){
 const c=m?.content??m?.message??m?.text??'';
 if(typeof c==='string')return c;
 if(Array.isArray(c))return c.map(part=>{
  if(typeof part==='string')return part;
  if(typeof part?.text==='string')return part.text;
  if(part?.type==='tool_use'||part?.type==='tool_result'||part?.content_type==='code')return part.text||part.input||part.name||'';
  return '';
 }).filter(Boolean).join('\n');
 if(typeof c?.text==='string')return c.text;
 if(Array.isArray(c?.parts))return c.parts.filter(x=>typeof x==='string'||typeof x?.text==='string'||x?.kind==='text').map(x=>typeof x==='string'?x:(x.text||'')).join('\n');
 return '';
}
function chatgptKind(msg){
 const role=roleOf(msg);
 const contentType=String(msg?.content?.content_type||msg?.content_type||'').toLowerCase();
 const recipient=String(msg?.recipient||'').toLowerCase();
 if(role==='tool'||contentType==='execution_output'||contentType==='system_error'||recipient==='all'&&role==='tool')return 'tool';
 if(contentType==='code'||recipient&&recipient!=='all')return 'tool-call';
 return '';
}
function timestampOf(m){
 const ts=m?.create_time??m?.timestamp??m?.created_at??null;
 if(ts==null||ts==='')return {ok:true,at:null};
 try{
  if(typeof ts==='number'){
   if(!Number.isFinite(ts))return {ok:false};
   const date=new Date(ts < 1e11 ? ts*1000 : ts);
   if(Number.isNaN(date.getTime()))return {ok:false};
   return {ok:true,at:date.toISOString()};
  }
  if(typeof ts==='string'){
   const parsed=Date.parse(ts);
   if(Number.isNaN(parsed))return {ok:false};
   const date=new Date(parsed);
   if(Number.isNaN(date.getTime()))return {ok:false};
   return {ok:true,at:date.toISOString()};
  }
  return {ok:false};
 }catch{return {ok:false};}
}
function normalizeMessage(m, conversation, idx, stats){
 try{
  const role=roleOf(m);const text=contentOf(m).trim();if(!text)return null;
  const stamp=timestampOf(m);
  if(!stamp.ok){if(stats)stats.skipped++;return null;}
  const kind=m?.kind||chatgptKind(m);
  const branch=m?.branch||'';
  return {id:String(m?.id??idx),role,text,conversation:conversation||'Imported conversation',at:stamp.at,kind,branch,label:m?.label||''};
 }catch{if(stats)stats.skipped++;return null;}
}
function parseConversationArray(arr,title='Imported conversation',stats){
 if(!Array.isArray(arr))throw new Error('Expected an array of messages.');
 return arr.map((x,i)=>normalizeMessage(x,title,i,stats)).filter(Boolean);
}
function mappingNodes(mapping){
 return Object.entries(mapping).map(([id,node])=>({id, parent:node?.parent??null, msg:node?.message, children:Array.isArray(node?.children)?node.children:[]}));
}
function walkParents(start, parentOf){
 const ids=[],seen=new Set();
 let id=start;
 while(id!=null && id!=='' && !seen.has(id)){
  seen.add(id);
  ids.push(id);
  id=parentOf(id);
 }
 ids.reverse();
 return ids;
}
function parseChatGPTConversation(conv, stats, options={}){
 const mapping=conv?.mapping;
 if(!mapping || typeof mapping!=='object')throw new Error('ChatGPT conversation mapping is missing.');
 const nodes=new Map(mappingNodes(mapping).map(x=>[x.id,x]));
 const useActive=options.activeBranch!==false;
 const current=conv?.current_node;
 let selected;
 if(useActive && current && nodes.has(current)){
  selected=walkParents(current,id=>nodes.get(id)?.parent).map(id=>nodes.get(id)).filter(x=>x?.msg);
 }else{
  const values=[...nodes.values()].filter(x=>x.msg);
  const depthMemo=new Map();
  function depth(id){
   if(depthMemo.has(id))return depthMemo.get(id);
   let d=0,cur=id;const seen=new Set();
   while(cur && nodes.has(cur) && !seen.has(cur)){
    seen.add(cur);
    const parent=nodes.get(cur).parent;
    if(!parent)break;
    d++;cur=parent;
   }
   depthMemo.set(id,d);return d;
  }
  values.sort((a,b)=>depth(a.id)-depth(b.id));
  selected=values;
 }
 const activeIds=new Set(selected.map(node=>node.id));
 const messages=selected.map((node,i)=>normalizeMessage({...node.msg,branch:'active',label:chatgptKind(node.msg)==='tool'||chatgptKind(node.msg)==='tool-call'?'Tool call':''},conv.title||'ChatGPT conversation',i,stats)).filter(Boolean);
 if(options.includeAlternates){
  const extras=[...nodes.values()].filter(node=>node.msg && !activeIds.has(node.id));
  extras.forEach((node,i)=>{
   const kind=chatgptKind(node.msg);
   const normalized=normalizeMessage({...node.msg,branch:'alternate',label:kind?'Alternate branch · tool call':'Alternate branch'},conv.title||'ChatGPT conversation',selected.length+i,stats);
   if(normalized)messages.push(normalized);
  });
 }
 return messages;
}
function portableText(parts){
 if(!Array.isArray(parts))return '';
 return parts.filter(p=>p && (p.kind==='text'||typeof p.text==='string') && typeof p.text==='string').map(p=>p.text).join('\n');
}
function parsePortableRecords(records, stats){
 const conversations=new Map(), messages=[];
 for(const record of records){
  if(!record || typeof record!=='object'){stats.skipped++;continue;}
  if(record.type==='manifest'||record.type==='memory'||record.type==='profile')continue;
  if(record.type==='conversation'){
   if(typeof record.id==='string'&&record.id)conversations.set(record.id,record);
   else stats.skipped++;
   continue;
  }
  if(record.type==='message'){messages.push(record);continue;}
  stats.skipped++;
 }
 const byConv=new Map();
 for(const message of messages){
  const cid=typeof message.conversation_id==='string'?message.conversation_id:'';
  if(!byConv.has(cid))byConv.set(cid,[]);
  byConv.get(cid).push(message);
 }
 const out=[];
 for(const [cid, group] of byConv){
  const conv=conversations.get(cid);
  const title=conv?.title||group.find(m=>m.legacy_title)?.legacy_title||'Memory.Vault conversation';
  const byId=new Map(group.filter(m=>typeof m.id==='string').map(m=>[m.id,m]));
  let chosen=group;
  if(conv?.active_leaf && byId.has(conv.active_leaf)){
   const path=walkParents(conv.active_leaf,id=>byId.get(id)?.parent_id??null);
   chosen=path.map(id=>byId.get(id)).filter(Boolean);
  }
  chosen.forEach((message,i)=>{
   const text=portableText(message.parts).trim();
   if(!text){stats.skipped++;return;}
   const normalized=normalizeMessage({id:message.id,role:message.role,text,created_at:message.created_at},title,i,stats);
   if(normalized)out.push(normalized);
  });
 }
 return out;
}
function looksLikePortable(records){
 return Array.isArray(records)&&records.some(x=>x&&x.type==='manifest'&&x.schema_version===1);
}
function looksLikeClaude(data){
 const rows=Array.isArray(data)?data:(Array.isArray(data?.conversations)?data.conversations:null);
 return Array.isArray(rows)&&rows.some(x=>Array.isArray(x?.chat_messages));
}
function parseClaudeConversation(conv, stats){
 const title=conv?.name||conv?.title||'Claude conversation';
 const rows=Array.isArray(conv?.chat_messages)?conv.chat_messages:[];
 return rows.map((message,i)=>normalizeMessage({
  id:message.uuid||message.id||i,
  role:message.sender||message.role,
  content:message.content||message.text,
  created_at:message.created_at||message.updated_at,
  kind: Array.isArray(message.content)&&message.content.some(part=>part?.type==='tool_use'||part?.type==='tool_result')?'tool-call':'',
  label: Array.isArray(message.content)&&message.content.some(part=>part?.type==='tool_use'||part?.type==='tool_result')?'Tool call':''
 },title,i,stats)).filter(Boolean);
}
function looksLikeGemini(data){
 if(Array.isArray(data?.conversations)&&data.conversations.some(x=>Array.isArray(x?.messages)||Array.isArray(x?.conversation)))return true;
 if(Array.isArray(data)&&data.some(x=>x?.header==='Gemini Apps'||Array.isArray(x?.userInteractions)||x?.title&&String(x.title).startsWith('Prompted')))return true;
 return false;
}
function parseGeminiConversation(conv, stats){
 const title=conv?.title||conv?.name||'Gemini conversation';
 const rows=Array.isArray(conv?.messages)?conv.messages:Array.isArray(conv?.conversation)?conv.conversation:[];
 return rows.map((message,i)=>normalizeMessage({
  id:message.id||i,
  role:message.role||message.author,
  content:message.parts||message.content||message.text,
  created_at:message.created_at||message.timestamp||message.create_time
 },title,i,stats)).filter(Boolean);
}
function parseGeminiActivity(records, stats){
 const out=[];
 records.forEach((record,i)=>{
  if(!record||typeof record!=='object'){stats.skipped++;return;}
  const title=record.title||'Gemini Apps';
  const interactions=Array.isArray(record.userInteractions)?record.userInteractions:[];
  if(interactions.length){
   interactions.forEach(item=>{
    const prompt=item?.userInteraction?.request||item?.request||item?.prompt;
    const reply=item?.userInteraction?.response||item?.response;
    if(prompt){
     const user=normalizeMessage({role:'user',content:typeof prompt==='string'?prompt:JSON.stringify(prompt),created_at:record.time},title,out.length,stats);
     if(user)out.push(user);
    }
    if(reply){
     const assistant=normalizeMessage({role:'assistant',content:typeof reply==='string'?reply:JSON.stringify(reply),created_at:record.time},title,out.length,stats);
     if(assistant)out.push(assistant);
    }
   });
   return;
  }
  const text=contentOf(record).trim()||String(record.title||'').replace(/^Prompted\s+/i,'').trim();
  if(!text){stats.skipped++;return;}
  const role=/^Prompted\b/i.test(record.title||'')?'user':'assistant';
  const normalized=normalizeMessage({id:record.id||i,role,content:text,created_at:record.time||record.timestamp},'Gemini Apps',i,stats);
  if(normalized)out.push(normalized);
 });
 return out;
}
function parseJsonl(text, stats){
 const records=[];
 const lines=String(text).split(/\r?\n/);
 lines.forEach((line,i)=>{
  if(!line.trim())return;
  try{records.push(JSON.parse(line));}
  catch{stats.skipped++;stats.malformedLines++;stats.warnings.push(`Skipped invalid JSONL on line ${i+1}.`);}
 });
 return records;
}
function collectFromData(data, stats, options){
 let messages=[];
 if(Array.isArray(data)){
  if(looksLikePortable(data))messages=parsePortableRecords(data,stats);
  else if(looksLikeClaude(data))messages=data.flatMap(x=>{try{return parseClaudeConversation(x,stats);}catch{stats.skipped++;return [];}});
  else if(looksLikeGemini(data))messages=parseGeminiActivity(data,stats);
  else if(data.some(x=>x?.mapping))messages=data.flatMap(x=>{try{return parseChatGPTConversation(x,stats,options);}catch{stats.skipped++;stats.warnings.push('Skipped a ChatGPT conversation that could not be parsed.');return [];}});
  else if(data.some(x=>Array.isArray(x?.chat_messages)))messages=data.flatMap(x=>parseClaudeConversation(x,stats));
  else if(data.some(x=>Array.isArray(x?.messages)))messages=data.flatMap(x=>parseConversationArray(x.messages||[],x.title,stats));
  else messages=parseConversationArray(data,'Imported conversation',stats);
 }else if(data&&typeof data==='object'){
  if(data.type==='manifest'&&data.schema_version===1)throw new Error('Memory.Vault portable exports are JSONL. Choose the .jsonl file.');
  if(data.mapping)messages=parseChatGPTConversation(data,stats,options);
  else if(Array.isArray(data.chat_messages))messages=parseClaudeConversation(data,stats);
  else if(looksLikeGemini(data))messages=Array.isArray(data.conversations)?data.conversations.flatMap(x=>parseGeminiConversation(x,stats)):parseGeminiActivity([data],stats);
  else if(Array.isArray(data.messages))messages=parseConversationArray(data.messages,data.title,stats);
  else if(Array.isArray(data.conversations))messages=data.conversations.flatMap(x=>{
   try{
    if(x.mapping)return parseChatGPTConversation(x,stats,options);
    if(Array.isArray(x.chat_messages))return parseClaudeConversation(x,stats);
    if(Array.isArray(x.messages)||Array.isArray(x.conversation))return parseGeminiConversation(x,stats);
    return parseConversationArray(x.messages||[],x.title,stats);
   }
   catch{stats.skipped++;return [];}
  });
  else if(Array.isArray(data.records)&&looksLikePortable([data,...data.records]))messages=parsePortableRecords([data,...data.records],stats);
  else throw new Error('Unsupported history structure. Expected ChatGPT conversations.json, Claude conversations.json, Gemini JSON, Memory.Vault portable JSONL, or a generic messages array.');
 }else throw new Error('Unsupported history structure.');
 return messages.filter(x=>['assistant','user','system','developer','tool',''].includes(x.role));
}
function parseHistoryDetailed(text,filename='history.json',options={}){
 const stats={skipped:0,truncated:0,malformedLines:0,warnings:[]};
 let data;
 if(/\.jsonl$/i.test(filename) || looksLikeJsonl(text)){
  data=parseJsonl(text,stats);
 }else{
  try{data=JSON.parse(text);}catch{throw new Error('Invalid JSON. Export a JSON or JSONL file, not a ZIP archive.');}
 }
 let messages=collectFromData(data,stats,options);
 if(messages.length>MESSAGE_LIMIT){
  stats.truncated=messages.length-MESSAGE_LIMIT;
  stats.warnings.push(`Imported the first ${MESSAGE_LIMIT} messages and skipped ${stats.truncated} more.`);
  messages=messages.slice(0,MESSAGE_LIMIT);
 }
 if(stats.skipped)stats.warnings.push(`Skipped ${stats.skipped} malformed or empty record${stats.skipped===1?'':'s'}.`);
 return {messages,skipped:stats.skipped,truncated:stats.truncated,malformedLines:stats.malformedLines,warnings:stats.warnings,limit:MESSAGE_LIMIT};
}
function looksLikeJsonl(text){
 const trimmed=String(text||'').trim();
 if(!trimmed || trimmed.startsWith('[')||trimmed.startsWith('{')&&!trimmed.includes('\n'))return false;
 const first=trimmed.split(/\r?\n/).find(Boolean);
 try{const row=JSON.parse(first);return !!(row&&(row.type==='manifest'||row.role||row.mapping||row.messages));}catch{return false;}
}
function parseHistory(text,filename='history.json',options){
 return parseHistoryDetailed(text,filename,{...options,includeAlternates:options?.includeAlternates===true}).messages;
}
return {parseHistory,parseHistoryDetailed,parseChatGPTConversation,parseConversationArray,contentOf,MESSAGE_LIMIT,parseClaudeConversation,parseGeminiConversation};
});
