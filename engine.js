(function(root){
'use strict';
const normalize=s=>String(s).normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
function evaluate(response, rules){
 if(!Array.isArray(rules))throw Error('Rules must be an array');
 return rules.map(r=>{if(!['contains','excludes'].includes(r.type)||typeof r.text!=='string'||!r.text.trim())throw Error('Invalid rule');const found=normalize(response).includes(normalize(r.text));return {...r,pass:r.type==='contains'?found:!found};});
}
function parseRules(text){return text.split('\n').filter(x=>x.trim()).map(line=>{const m=line.match(/^\s*([+-])\s*(.+?)\s*$/);if(!m)throw Error('Start each rule with + or -');return {type:m[1]==='+'?'contains':'excludes',text:m[2]};});}
const api={evaluate,parseRules};if(typeof module!=='undefined')module.exports=api;else root.PersonaTrace=api;
})(globalThis);
