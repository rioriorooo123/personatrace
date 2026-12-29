(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.PersonaTraceCrypto=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const enc=new TextEncoder(), dec=new TextDecoder();
const V1_ITERATIONS=250000;
const V2_ITERATIONS=600000;
function to64(bytes){let binary='';for(const x of bytes)binary+=String.fromCharCode(x);return btoa(binary);}
function from64(s){if(typeof s!=='string'||s.length>30000000)throw Error('Invalid encoded data');return Uint8Array.from(atob(s), c=>c.charCodeAt(0));}
function passphraseStrength(p){
 if(typeof p!=='string'||p.length<10)return 'short';
 const unique=new Set(p).size;
 if(unique<=2)return 'weak';
 if(/^(.)\1+$/.test(p))return 'weak';
 if(/^(.{1,4})\1+$/.test(p))return 'weak';
 const lower=p.toLowerCase();
 const sequences=['01234567890123456789','abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyz','qwertyuiopasdfghjklzxcvbnm'];
 if(sequences.some(seq=>seq.includes(lower)||[...seq].reverse().join('').includes(lower)))return 'weak';
 return 'ok';
}
async function keyFor(pass,salt,iterations){
 if(typeof pass!=='string'||pass.length<10)throw new Error('Use a passphrase of at least 10 characters.');
 const base=await crypto.subtle.importKey('raw',enc.encode(pass),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
function aadForV2(box){
 return enc.encode(['personatrace-encrypted', String(box.version), box.kdf, String(box.iterations), box.salt, box.iv].join('|'));
}
async function encrypt(value,pass){
 if(!crypto?.subtle)throw new Error('Web Crypto unavailable. Open the app over HTTPS.');
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
 const iterations=V2_ITERATIONS;
 const key=await keyFor(pass,salt,iterations);
 const box={format:'personatrace-encrypted',version:2,kdf:'PBKDF2-SHA256',iterations,salt:to64(salt),iv:to64(iv)};
 const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aadForV2(box)},key,enc.encode(JSON.stringify(value)));
 return {...box,ciphertext:to64(new Uint8Array(ciphertext))};
}
async function decrypt(box,pass){
 if(box?.format!=='personatrace-encrypted'||box.kdf!=='PBKDF2-SHA256')throw Error('Unsupported encrypted file.');
 if(!crypto?.subtle)throw Error('Web Crypto unavailable.');
 if(box.version===1){
  if(box.iterations<100000||box.iterations>1000000)throw Error('Unsupported encrypted file.');
  const key=await keyFor(pass,from64(box.salt),box.iterations);
  try{const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:from64(box.iv)},key,from64(box.ciphertext));return JSON.parse(dec.decode(data));}
  catch{throw Error('Unable to decrypt. Check the passphrase or file integrity.');}
 }
 if(box.version===2){
  if(box.iterations<600000||box.iterations>2000000)throw Error('Unsupported encrypted file.');
  const key=await keyFor(pass,from64(box.salt),box.iterations);
  try{const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:from64(box.iv),additionalData:aadForV2(box)},key,from64(box.ciphertext));return JSON.parse(dec.decode(data));}
  catch{throw Error('Unable to decrypt. Check the passphrase or file integrity.');}
 }
 throw Error('Unsupported encrypted file.');
}
return {encrypt,decrypt,passphraseStrength,V1_ITERATIONS,V2_ITERATIONS};
});
