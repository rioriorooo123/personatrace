(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.PersonaTraceApi=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
function validateEndpoint(endpoint){let u;try{u=new URL(endpoint);}catch{throw Error('Enter a valid endpoint URL.');}if(u.username||u.password||u.hash)throw Error('URL cannot include embedded credentials or fragments.');if(u.protocol!=='https:' && !(u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname)))throw Error('Use HTTPS, or HTTP on localhost only.');return u.href;}
function destinationHost(endpoint){return new URL(validateEndpoint(endpoint)).host;}
function extractText(json){const a=json?.choices?.[0]?.message?.content;if(typeof a==='string')return a;if(Array.isArray(a))return a.map(x=>x?.text||'').join('\n');if(typeof json?.output_text==='string')return json.output_text;throw Error('Unsupported response format. Expected OpenAI-compatible chat completions.');}
function finishReason(json){return json?.choices?.[0]?.finish_reason||json?.choices?.[0]?.finishReason||null;}
function inspectAnswer(json){
 const text=extractText(json);
 const reason=finishReason(json);
 const empty=!String(text||'').trim();
 const truncated=reason==='length'||reason==='max_tokens';
 return {text, empty, truncated, finishReason:reason};
}
async function complete({endpoint,model,prompt,profile,key,fetcher=fetch,timeoutMs=30000,signal}={}){
 const target=validateEndpoint(endpoint);if(!String(model||'').trim())throw Error('Enter a model name.');if(!String(prompt||'').trim())throw Error('Enter a prompt.');
 const headers={'Content-Type':'application/json'};if(key)headers.Authorization='Bearer '+key;
 const messages=[];if(profile?.trim())messages.push({role:'system',content:profile});messages.push({role:'user',content:prompt});
 const controller=typeof AbortController==='function'?new AbortController():null;
 const onAbort=()=>controller?.abort();
 if(signal){
  if(signal.aborted)controller?.abort();
  else signal.addEventListener('abort',onAbort,{once:true});
 }
 const timer=controller&&timeoutMs>0?setTimeout(()=>controller.abort(),timeoutMs):null;
 try{
  const response=await fetcher(target,{method:'POST',headers,body:JSON.stringify({model,messages,stream:false}),signal:controller?.signal,credentials:'omit',redirect:'error'});
  if(response.redirected)throw Error('The endpoint redirected the request. Refusing to follow redirects.');
  if(!response.ok)throw Error(`API request failed (HTTP ${response.status}). Check CORS, endpoint, and credentials.`);
  const inspected=inspectAnswer(await response.json());
  complete.lastResult=inspected;
  return inspected.text;
 }catch(e){
  if(e?.name==='AbortError')throw Error(signal?.aborted?'Request cancelled.':'Request timed out.');
  if(e?.name==='TypeError' && /redirect/i.test(String(e.message||'')))throw Error('The endpoint redirected the request. Refusing to follow redirects.');
  throw e;
 }finally{
  if(timer)clearTimeout(timer);
  if(signal)signal.removeEventListener('abort',onAbort);
 }
}
return {validateEndpoint,destinationHost,extractText,inspectAnswer,complete};
});
