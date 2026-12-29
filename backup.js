(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.PersonaTraceBackup=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
function isRecord(value){return !!value && typeof value==='object' && typeof value.id==='string' && value.id;}
function snapshot(cases,runs){
 if(!Array.isArray(cases)||!Array.isArray(runs))throw Error('Backup requires cases and runs arrays.');
 return {format:'personatrace-backup',version:1,exportedAt:new Date().toISOString(),cases:cases.filter(isRecord),runs:runs.filter(isRecord)};
}
function parseBackup(data){
 if(!data||typeof data!=='object')throw Error('Unsupported backup format.');
 if(data.format!=='personatrace-backup'||data.version!==1)throw Error('Unsupported backup format.');
 if(!Array.isArray(data.cases)||!Array.isArray(data.runs))throw Error('Backup is missing cases or runs.');
 const cases=data.cases.filter(item=>isRecord(item)&&item.data&&typeof item.data==='object');
 const runs=data.runs.filter(item=>isRecord(item)&&item.data&&typeof item.data==='object');
 if(cases.length!==data.cases.length||runs.length!==data.runs.length)throw Error('Backup contains invalid records.');
 return {format:'personatrace-backup',version:1,exportedAt:data.exportedAt||null,cases,runs};
}
function mergeById(existing,incoming){
 const map=new Map((existing||[]).map(item=>[item.id,item]));
 for(const item of incoming||[])map.set(item.id,item);
 return [...map.values()];
}
return {snapshot,parseBackup,mergeById};
});
