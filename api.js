(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.PersonaTraceApi=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
function validateEndpoint(endpoint){let u;try{u=new URL(endpoint);}catch{throw Error('Enter a valid endpoint URL.');}if(u.username||u.password||u.hash)throw Error('URL cannot include embedded credentials or fragments.');if(u.protocol!=='https:' && !(u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname)))throw Error('Use HTTPS, or HTTP on localhost only.');return u.href;}
function extractText(json){const a=json?.choices?.[0]?.message?.content;if(typeof a==='string')return a;if(Array.isArray(a))return a.map(x=>x?.text||'').join('\n');if(typeof json?.output_text==='string')return json.output_text;throw Error('Unsupported response format. Expected OpenAI-compatible chat completions.');}
async function complete({endpoint,model,prompt,profile,key,fetcher=fetch}){
 const target=validateEndpoint(endpoint);if(!String(model||'').trim())throw Error('Enter a model name.');if(!String(prompt||'').trim())throw Error('Enter a prompt.');
 const headers={'Content-Type':'application/json'};if(key)headers.Authorization='Bearer '+key;
 const messages=[];if(profile?.trim())messages.push({role:'system',content:profile});messages.push({role:'user',content:prompt});
 const response=await fetcher(target,{method:'POST',headers,body:JSON.stringify({model,messages,stream:false})});
 if(!response.ok)throw Error(`API request failed (HTTP ${response.status}). Check CORS, endpoint, and credentials.`);
 return extractText(await response.json());
}
return {validateEndpoint,extractText,complete};
});
