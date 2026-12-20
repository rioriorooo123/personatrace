(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.PersonaTraceSemantic=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';let worker=null,extractorPromise=null;
function cosine(a,b){if(!a||!b||a.length!==b.length||!a.length)throw Error('Invalid embeddings');let dot=0,aa=0,bb=0;for(let i=0;i<a.length;i++){dot+=a[i]*b[i];aa+=a[i]*a[i];bb+=b[i]*b[i];}return aa&&bb?dot/Math.sqrt(aa*bb):0;}
async function load(){
 if(!extractorPromise)extractorPromise=import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1').then(({pipeline})=>pipeline('feature-extraction','Xenova/all-MiniLM-L6-v2',{device:'wasm',dtype:'q8'})).catch(e=>{extractorPromise=null;throw e;});
 return extractorPromise;
}
async function similarity(a,b){const p=await load();const out=await p([String(a),String(b)],{pooling:'mean',normalize:true});const rows=out.tolist();if(rows.length!==2)throw Error('Embedding model returned unexpected dimensions');return cosine(rows[0],rows[1]);}
return {cosine,similarity};
});
