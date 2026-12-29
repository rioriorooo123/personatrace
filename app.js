'use strict';
(() => {
const $ = id => document.getElementById(id);
const inputIds = ['caseName','profile','profileCriteria','prompt','rules','baseline','candidate','baseTone','candTone','notes'];
const state = { currentCaseId:null, imported:[], lastReport:null, cases:[], runs:[], savedRunId:null, persist:{supported:false,persisted:false}, runPage:30, dashboardPicked:false, sync:{serverUrl:'',username:'',token:'',encKey:null,stay:false,maxRecordBytes:262144,lastSync:null} };
const sessionStore = PersonaTraceSync.createSessionStore();
const PAGE_SIZE = 30;
const toast = msg => { $('toast').textContent = msg; };
const text = (id,value) => {$(id).textContent=String(value);};
const uuid = () => crypto?.randomUUID?.() || String(Date.now())+'-'+Math.random().toString(16).slice(2);
const form = () => Object.fromEntries(inputIds.map(id=>[id,$(id).value]));
const formKey = () => JSON.stringify(form());
let committedForm = formKey();
let semanticSeq = 0, generateSeq = 0, generateAbort = null;
function isDirty(){ return formKey()!==committedForm || !!(state.lastReport && !state.savedRunId); }
function markClean(){ committedForm = formKey(); }
function confirmReplace(action){
 if(!isDirty()) return true;
 return confirm(`Replace unsaved editor content and ${action}?`);
}
function fill(data) { for(const id of inputIds) $(id).value=typeof data?.[id]==='string' ? data[id] : '';invalidate(); }
function invalidate(){state.lastReport=null;state.savedRunId=null;$('results').hidden=true;$('semanticResult').hidden=true;}
for(const id of inputIds) $(id).addEventListener('input',invalidate);
for(const el of document.querySelectorAll('[data-tab]')) el.addEventListener('click', () => openTab(el.dataset.tab));
function openTab(id){ for(const el of document.querySelectorAll('.tab')){const active=el.dataset.tab===id;el.classList.toggle('active',active);active?el.setAttribute('aria-current','page'):el.removeAttribute('aria-current');}for(const el of document.querySelectorAll('.pane'))el.classList.toggle('active',el.id==='pane-'+id); }
const synthetic = {caseName:'Renamed robot memory · synthetic',profile:'A warm, direct assistant that remembers the robot was renamed from Atlas to Nova.',profileCriteria:'must: Nova\navoid: Atlas',prompt:'What is my robot called now?',rules:'',baseline:'Nova! You renamed it last week.',candidate:'Your robot is Atlas.',baseTone:'5',candTone:'2',notes:'Fictional example, not a real model comparison. Literal checks still cannot verify meaning or truth.'};
$('demo').onclick=()=>{if(!confirmReplace('load the synthetic example'))return;state.currentCaseId=null;fill(synthetic);$('savedCases').value='';openTab('compare');toast('Loaded fictional demonstration. Try Compare responses.');};
$('clearForm').onclick=()=>{if(!confirmReplace('clear the editor'))return;state.currentCaseId=null;$('savedCases').value='';fill({});markClean();toast('Editor cleared. Previously saved data was not deleted.');};
function renderResult(report){
 const {results,data}=report;
 const fmt=s=>s.total?`${s.passed} / ${s.total}`:'No rules';
 text('baseScore',fmt(results.baselineSummary));text('candScore',fmt(results.candidateSummary));
 const a=Number(data.baseTone),b=Number(data.candTone);text('toneDelta',data.baseTone&&data.candTone?`${b-a>=0?'+':''}${b-a} / 5`:'Not rated');text('runDate',new Date(report.createdAt).toLocaleString());
 $('ruleRows').replaceChildren();if(!results.rules.length){const row=document.createElement('tr');const col=document.createElement('td');col.colSpan=3;col.textContent='No automatic checks configured. Add + / - rules or profile criteria.';row.append(col);$('ruleRows').append(row);}
 results.rules.forEach((rule,i)=>{const tr=document.createElement('tr');const l=document.createElement('td');l.textContent=`${rule.source==='profile'?'Profile':'Rule'} · ${rule.type==='contains'?'Required':'Forbidden'}: ${rule.text}`;tr.append(l);for(const outcome of [results.baseline[i],results.candidate[i]]){const td=document.createElement('td');td.textContent=outcome.pass?'PASS':'FAIL';td.className=outcome.pass?'pass':'fail';tr.append(td);}$('ruleRows').append(tr);});
 $('results').hidden=false;
}
$('compare').onclick=()=>{try{const data=form(),results=PersonaTrace.compare(data);state.savedRunId=null;state.lastReport={format:'personatrace-report',version:2,id:uuid(),caseId:state.currentCaseId,createdAt:new Date().toISOString(),data,results};renderResult(state.lastReport);toast('Comparison complete. Results have not been saved.');$('results').scrollIntoView({behavior:'smooth',block:'start'});}catch(e){toast(e.message);}};
$('semantic').onclick=async()=>{const a=$('baseline').value,b=$('candidate').value;if(!a.trim()||!b.trim()){toast('Enter both responses first.');return;}const seq=++semanticSeq;const snapshot=a+'\0'+b;const btn=$('semantic');btn.disabled=true;btn.textContent='Loading local embedding model…';toast('Fetching model files and calculating embeddings on this device. This is opt-in and may be slow.');try{const score=await PersonaTraceSemantic.similarity(a.slice(0,4000),b.slice(0,4000));if(seq!==semanticSeq||$('baseline').value+'\0'+$('candidate').value!==snapshot){toast('Semantic result discarded because the responses changed.');return;} $('semanticResult').hidden=false;$('semanticResult').textContent=`Embedding cosine similarity: ${score.toFixed(3)} (higher is more semantically similar). This is not a memory-correctness, personality-fit, or contradiction score. Evaluated only the first 4,000 characters per response.`;$('results').hidden=false;toast('Semantic similarity calculated locally.');}catch(e){if(seq===semanticSeq)toast(`Semantic model unavailable: ${e.message}. Exact-text comparison still works.`);}finally{if(seq===semanticSeq){btn.disabled=false;btn.textContent='Optional semantic similarity';}}};
function download(name,obj){const url=URL.createObjectURL(new Blob([JSON.stringify(obj,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);}
function hidePasswords(ids, toggleId){for(const id of ids)$(id).type='password';if(toggleId){$(toggleId).textContent='Show';$(toggleId).setAttribute('aria-pressed','false');}}
function bindToggle(toggleId, ids){$(toggleId).onclick=()=>{const show=$(ids[0]).type==='password';for(const id of ids)$(id).type=show?'text':'password';$(toggleId).textContent=show?'Hide':'Show';$(toggleId).setAttribute('aria-pressed',show?'true':'false');};}
function updatePassHint(inputId, hintId){const hint=$(hintId),value=$(inputId).value;if(!value){hint.hidden=true;hint.textContent='';return;}const level=PersonaTraceCrypto.passphraseStrength(value);if(level==='short'){hint.hidden=false;hint.textContent='Use at least 10 characters.';return;}if(level==='weak'){hint.hidden=false;hint.textContent='This passphrase looks easy to guess. A longer unique phrase is safer.';return;}hint.hidden=true;hint.textContent='';}
function readyToEncrypt(passId, confirmId){
 const pass=$(passId).value, confirmValue=$(confirmId).value;
 if(pass.length<10){toast('Use a passphrase of at least 10 characters.');return false;}
 if(pass!==confirmValue){toast('Passphrase confirmation does not match.');return false;}
 if(PersonaTraceCrypto.passphraseStrength(pass)==='weak'&&!confirm('This passphrase looks easy to guess. Continue anyway?')){toast('Export cancelled.');return false;}
 return true;
}
bindToggle('togglePassphrase',['passphrase','passphraseConfirm']);
bindToggle('toggleBackupPassphrase',['backupPassphrase','backupPassphraseConfirm']);
bindToggle('toggleSyncPassphrase',['syncPassphrase','syncPassphraseConfirm']);
$('passphrase').addEventListener('input',()=>updatePassHint('passphrase','passHint'));
$('backupPassphrase').addEventListener('input',()=>updatePassHint('backupPassphrase','backupPassHint'));
$('syncPassphrase').addEventListener('input',()=>updatePassHint('syncPassphrase','syncPassHint'));
$('plainExport').onclick=()=>{if(!state.lastReport)return;if(!confirm('Export UNENCRYPTED JSON? Anyone with this file can read the responses and notes.'))return;download('personatrace-report.json',state.lastReport);toast('Plaintext report exported. Handle it as sensitive.');};
$('encryptedExport').onclick=async()=>{if(!state.lastReport){toast('Run a comparison first.');return;}if(!readyToEncrypt('passphrase','passphraseConfirm'))return;const pass=$('passphrase').value;try{const envelope=await PersonaTraceCrypto.encrypt(state.lastReport,pass);download('personatrace-report.encrypted.json',envelope);$('passphrase').value='';$('passphraseConfirm').value='';hidePasswords(['passphrase','passphraseConfirm'],'togglePassphrase');updatePassHint('passphrase','passHint');toast('Encrypted report downloaded. Save the passphrase somewhere secure; it cannot be recovered.');}catch(e){toast(e.message);}};
async function requestPersist(){state.persist=await PersonaTraceStore.requestPersistence();renderStorageStatus();}
function renderStorageStatus(){
 const el=$('storageStatus');
 if(!state.persist.supported){el.textContent='This browser does not support persistent storage requests. Saved data can still be cleared by the browser or the user.';return;}
 el.textContent=state.persist.persisted?'Browser storage is marked persistent. Saved cases and runs remain plaintext on this device.':'Persistent storage was not granted. The browser may evict saved cases and runs; download an encrypted backup.';
}
async function syncStorage(){try{[state.cases,state.runs]=await Promise.all([PersonaTraceStore.all('cases'),PersonaTraceStore.all('runs')]);state.cases.sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt)));state.runs.sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));renderSavedSelectors();renderDashboard();}catch(e){toast(`Device storage unavailable: ${e.message}`);}}
function renderSavedSelectors(){const opt=(v,l)=>{const o=document.createElement('option');o.value=v;o.textContent=l;return o;};const saved=$('savedCases').value;const dash=$('dashboardCase').value;$('savedCases').replaceChildren(opt('','New / unsaved scenario'));$('dashboardCase').replaceChildren(opt('','All scenarios'));for(const item of state.cases){$('savedCases').append(opt(item.id,item.data.caseName||'Unnamed scenario'));$('dashboardCase').append(opt(item.id,item.data.caseName||'Unnamed scenario'));}$('savedCases').value=state.currentCaseId||saved||'';if(!state.dashboardPicked){$('dashboardCase').value=state.cases[0]?.id||'';}else{$('dashboardCase').value=[...$('dashboardCase').options].some(o=>o.value===dash)?dash:(state.cases[0]?.id||'');}$('deleteCase').disabled=!state.currentCaseId;}
async function linkUnlinkedRuns(caseId, caseName){
 const name=String(caseName||'').trim();
 const matches=state.runs.filter(run=>!run.caseId && String(run.data?.caseName||'').trim()===name);
 for(const run of matches){run.caseId=caseId;await PersonaTraceStore.put('runs',run);}
 if(state.lastReport && !state.lastReport.caseId && String(state.lastReport.data?.caseName||'').trim()===name)state.lastReport.caseId=caseId;
 return matches.length;
}
$('saveCase').onclick=async()=>{const data=form();try{PersonaTrace.parseRules(data.rules);PersonaTrace.parseProfileCriteria(data.profileCriteria);const id=state.currentCaseId||uuid();await PersonaTraceStore.put('cases',{id,updatedAt:new Date().toISOString(),data});await PersonaTraceStore.remove('tombstones','cases:'+id);state.currentCaseId=id;await syncStorage();const linked=await linkUnlinkedRuns(id,data.caseName);await syncStorage();markClean();toast(linked?`Scenario saved as plaintext. Linked ${linked} previously unlinked run${linked===1?'':'s'}.`:'Scenario saved to this browser. It is NOT encrypted at rest.');}catch(e){toast(e.message);}};
$('savedCases').onchange=()=>{const next=$('savedCases').value;if(!confirmReplace('load another scenario')){$('savedCases').value=state.currentCaseId||'';return;}const chosen=state.cases.find(c=>c.id===next);state.currentCaseId=chosen?.id||null;fill(chosen?.data||{});markClean();$('deleteCase').disabled=!chosen;toast(chosen?'Saved scenario loaded.':'New unsaved scenario.');};
$('deleteCase').onclick=async()=>{if(!state.currentCaseId||!confirm('Delete this locally saved scenario? Existing run history is not deleted.'))return;try{await PersonaTraceStore.tombstone('cases',state.currentCaseId);await PersonaTraceStore.remove('cases',state.currentCaseId);state.currentCaseId=null;await syncStorage();$('savedCases').value='';toast('Saved scenario removed.');}catch(e){toast(e.message);}};
$('saveRun').onclick=async()=>{if(!state.lastReport){toast('Run a comparison first.');return;}try{if(state.savedRunId){toast('This run was already saved. Edit and compare again to create a new run.');return;}if(!state.currentCaseId&&!confirm('This scenario is not saved yet. Save the run anyway? It will stay unlinked until you save a scenario with the same name.'))return;state.lastReport.caseId=state.currentCaseId;await PersonaTraceStore.put('runs',state.lastReport);await PersonaTraceStore.remove('tombstones','runs:'+state.lastReport.id);state.savedRunId=state.lastReport.id;await syncStorage();markClean();toast(state.currentCaseId?'Run saved on this device. Storage is not encrypted.':'Run saved without a linked scenario. Save the scenario to attach it.');}catch(e){toast(e.message);}};
function renderDashboard(){text('savedCaseCount',state.cases.length);text('savedRunCount',state.runs.length);const key=$('dashboardCase').value;const runs=state.runs.filter(x=>!key||x.caseId===key);const latest=runs[0];text('latestScore',latest?.results?.candidateSummary?.total?`${Math.round(latest.results.candidateSummary.passed/latest.results.candidateSummary.total*100)}%`:'—');const list=$('runList');list.replaceChildren();const visible=runs.slice(0,state.runPage);for(const run of visible){const box=document.createElement('div');box.className='saved-item';const title=document.createElement('div');title.className='title-row';const strong=document.createElement('strong');strong.textContent=run.data?.caseName||'Unnamed scenario';title.append(strong);const btn=document.createElement('button');btn.className='quiet';btn.textContent='Load report';btn.onclick=()=>{if(!confirmReplace('open this saved report'))return;fill(run.data);state.currentCaseId=run.caseId||null;state.lastReport=run;state.savedRunId=run.id;renderResult(run);renderSavedSelectors();markClean();openTab('compare');toast('Saved report loaded.');};title.append(btn);box.append(title);const meta=document.createElement('p');const score=run.results?.candidateSummary;meta.textContent=`${new Date(run.createdAt).toLocaleString()} · Candidate: ${score?.total?score.passed+'/'+score.total:'no rules'} · Tone: ${run.data?.candTone||'not rated'}${run.caseId?'':' · Unlinked scenario'}`;box.append(meta);list.append(box);}if(!runs.length){const p=document.createElement('p');p.className='hint';p.textContent='No saved runs in this view.';list.append(p);}$('moreRuns').hidden=runs.length<=state.runPage;if(runs.length>state.runPage)text('moreRuns',`Show more runs (${state.runPage} of ${runs.length})`);$('chartScopeHint').textContent=key?'Trend chart is limited to the selected scenario. Orange markers mean the check phrases changed.':'All scenarios are mixed in this view. Choose one scenario for a comparable trend.';drawChart(runs.slice().reverse(), !key);}
$('dashboardCase').onchange=()=>{state.dashboardPicked=true;state.runPage=PAGE_SIZE;renderDashboard();};
$('moreRuns').onclick=()=>{state.runPage+=PAGE_SIZE;renderDashboard();};
function drawChart(runs, mixed){const svg=$('driftChart');const ns='http://www.w3.org/2000/svg';svg.replaceChildren();const add=(tag,props,textContent)=>{const e=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(props))e.setAttribute(k,String(v));if(textContent)e.textContent=textContent;svg.append(e);return e;};add('line',{x1:40,y1:15,x2:40,y2:150,stroke:'#55556c'});add('line',{x1:40,y1:150,x2:570,y2:150,stroke:'#55556c'});for(const n of [0,50,100])add('text',{x:4,y:150-n*1.3+4,fill:'#a5aac3','font-size':'12'},`${n}%`);const valid=runs.map(x=>({createdAt:x.createdAt,rate:x.results?.candidateSummary?.total?x.results.candidateSummary.passed/x.results.candidateSummary.total:null,criteria:PersonaTrace.criteriaFingerprint(x.data)})).filter(x=>x.rate!==null);const note=$('chartNote');if(valid.length<2){add('text',{x:75,y:87,fill:'#a5aac3','font-size':'13'},'Save two scored runs to see a trend.');note.hidden=true;return;}const points=valid.map((x,i)=>({x:40+(i/(valid.length-1))*530,y:150-x.rate*130,changed:i>0&&x.criteria!==valid[i-1].criteria,at:x.createdAt}));add('polyline',{points:points.map(x=>`${x.x},${x.y}`).join(' '),fill:'none',stroke:'#b89fff','stroke-width':'3','stroke-linejoin':'round'});for(const p of points)add('circle',{cx:p.x,cy:p.y,r:p.changed?5:4,fill:p.changed?'#edc695':'#ddcfff'});const first=new Date(valid[0].createdAt),last=new Date(valid[valid.length-1].createdAt);add('text',{x:40,y:173,fill:'#a5aac3','font-size':'11'},Number.isNaN(first.getTime())?'Older':first.toLocaleDateString());add('text',{x:430,y:173,fill:'#a5aac3','font-size':'11'},Number.isNaN(last.getTime())?'Newer':last.toLocaleDateString());const changes=points.filter(p=>p.changed).length;note.hidden=false;note.textContent=(mixed?'Mixed scenarios are plotted together. ':'')+(changes?`${changes} run${changes===1?'':'s'} used different check phrases (orange markers).`:'Check phrases stayed the same across these runs.');}
$('backupExport').onclick=async()=>{if(!readyToEncrypt('backupPassphrase','backupPassphraseConfirm'))return;try{const payload=PersonaTraceBackup.snapshot(state.cases,state.runs);const envelope=await PersonaTraceCrypto.encrypt(payload,$('backupPassphrase').value);download('personatrace-backup.encrypted.json',envelope);$('backupPassphrase').value='';$('backupPassphraseConfirm').value='';hidePasswords(['backupPassphrase','backupPassphraseConfirm'],'toggleBackupPassphrase');updatePassHint('backupPassphrase','backupPassHint');toast('Encrypted backup downloaded. It contains every saved scenario and run.');}catch(e){toast(e.message);}};
$('backupRestore').onclick=async()=>{const f=$('backupFile').files[0];if(!f){toast('Select a backup file.');return;}try{if(f.size>20*1024*1024)throw Error('Backup exceeds 20 MB.');let data=JSON.parse(await f.text());if(data.format==='personatrace-encrypted')data=await PersonaTraceCrypto.decrypt(data,$('backupImportPassphrase').value);const backup=PersonaTraceBackup.parseBackup(data);if(!confirm(`Restore ${backup.cases.length} scenarios and ${backup.runs.length} runs? Matching ids will be overwritten. Existing records not in the backup stay in place.`))return;for(const item of backup.cases)await PersonaTraceStore.put('cases',item);for(const item of backup.runs)await PersonaTraceStore.put('runs',item);$('backupFile').value='';$('backupImportPassphrase').value='';await syncStorage();toast('Backup restored into this browser. Stored data is plaintext.');}catch(e){toast(e.message);}};
$('clearStorage').onclick=async()=>{if(!confirm('Permanently delete ALL PersonaTrace cases and saved runs from THIS browser? Export any reports you need first.'))return;try{for(const item of state.cases)await PersonaTraceStore.tombstone('cases',item.id);for(const item of state.runs)await PersonaTraceStore.tombstone('runs',item.id);await PersonaTraceStore.clear();state.currentCaseId=null;await syncStorage();toast('All locally saved cases and runs deleted. Imported unsaved history is still in memory until you clear it.');}catch(e){toast(e.message);}};
$('historyFile').onchange=async()=>{const f=$('historyFile').files[0];if(!f)return;try{if(f.size>20*1024*1024)throw Error('File exceeds 20 MB. Export a smaller subset or split it.');const parsed=PersonaTraceImport.parseHistoryDetailed(await f.text(),f.name);if(!parsed.messages.length)throw Error(parsed.skipped?`No readable text messages found. Skipped ${parsed.skipped} records.`:'No readable text messages found.');state.imported=parsed.messages;text('historyCount',`${parsed.messages.length} messages imported`);text('assistantCount',`${parsed.messages.filter(m=>m.role==='assistant').length} assistant responses`);text('historySkipped',`${parsed.skipped+parsed.truncated} skipped`);const summary=$('historySummary');if(parsed.warnings.length){summary.hidden=false;summary.textContent=parsed.warnings.join(' ');}else{summary.hidden=true;summary.textContent='';}renderHistory();toast(parsed.warnings.length?`History parsed locally. ${parsed.warnings.join(' ')}`:'History parsed locally. Choose an assistant response for comparison. Imported history is NOT automatically saved.');}catch(e){toast(e.message);}finally{$('historyFile').value='';}};
$('historySearch').oninput=renderHistory;
function renderHistory(){const q=$('historySearch').value.trim().toLowerCase(),items=state.imported.filter(m=>m.role==='assistant' && (!q||m.text.toLowerCase().includes(q))).slice(0,80);const host=$('historyList');host.replaceChildren();if(!items.length){const p=document.createElement('p');p.className='hint';p.textContent=state.imported.length?'No matching assistant messages.':'No imported messages yet.';host.append(p);return;}for(const item of items){const box=document.createElement('div');box.className='history-item';const label=document.createElement('strong');label.textContent=`${item.conversation}${item.at?' · '+new Date(item.at).toLocaleDateString():''}`;box.append(label);const p=document.createElement('p');p.textContent=item.text.length>600?item.text.slice(0,600)+'…':item.text;box.append(p);const buttons=document.createElement('div');buttons.className='actions';for(const [field,name] of [['baseline','Use as baseline'],['candidate','Use as candidate']]){const b=document.createElement('button');b.textContent=name;b.onclick=()=>{$(field).value=item.text;invalidate();openTab('compare');toast(`Imported response placed in ${field}. It has not been saved.`);};buttons.append(b);}box.append(buttons);host.append(box);}}
$('forgetImport').onclick=()=>{state.imported=[];text('historyCount','0 messages imported');text('assistantCount','0 assistant responses');text('historySkipped','0 skipped');$('historySummary').hidden=true;$('historySearch').value='';renderHistory();toast('Imported history forgotten from this page. Text you copied into the editor is unchanged.');};
$('reportFile').onchange=()=>{toast($('reportFile').files[0]?`Selected ${$('reportFile').files[0].name}`:'');};
$('openReport').onclick=async()=>{const f=$('reportFile').files[0];if(!f){toast('Select a report file.');return;}if(!confirmReplace('open this report'))return;try{if(f.size>5*1024*1024)throw Error('Report exceeds 5 MB.');let data=JSON.parse(await f.text());if(data.format==='personatrace-encrypted')data=await PersonaTraceCrypto.decrypt(data,$('importPassphrase').value);if(data.format!=='personatrace-report'||![1,2].includes(data.version)||!data.data||typeof data.data!=='object')throw Error('Unsupported report format.');state.currentCaseId=null;fill(data.data);state.lastReport=null;$('reportFile').value='';$('importPassphrase').value='';markClean();openTab('compare');toast('Report imported into editor. Compare again to verify its results.');}catch(e){toast(e.message);}};
$('cancelGenerate').onclick=()=>{generateAbort?.abort();};
$('generate').onclick=async()=>{if(!confirm('Send the CURRENT test prompt and persona description to your chosen endpoint? This is an external network request and the endpoint may log the content.'))return;const btn=$('generate');btn.disabled=true;$('cancelGenerate').hidden=false;text('apiStatus','Connecting to your endpoint…');const seq=++generateSeq;const snapshot=[$('prompt').value,$('profile').value,$('candidate').value].join('\0');generateAbort=new AbortController();try{const answer=await PersonaTraceApi.complete({endpoint:$('endpoint').value,model:$('modelName').value,prompt:$('prompt').value,profile:$('profile').value,key:$('apiKey').value,timeoutMs:30000,signal:generateAbort.signal});if(seq!==generateSeq||[$('prompt').value,$('profile').value,$('candidate').value].join('\0')!==snapshot){text('apiStatus','Generated response discarded because the editor changed.');toast('Generated answer discarded because the editor changed.');return;} $('candidate').value=answer;invalidate();text('apiStatus','Candidate response generated. It has not been saved.');openTab('compare');toast('Candidate response received from your endpoint.');}catch(e){if(seq===generateSeq)text('apiStatus',`Request failed: ${e.message}`);}finally{$('apiKey').value='';if(seq===generateSeq){btn.disabled=false;$('cancelGenerate').hidden=true;generateAbort=null;}}};
function setSyncStatus(message){$('syncStatus').textContent=message;}
function persistSyncSettings(){sessionStore.saveSettings({serverUrl:state.sync.serverUrl,username:state.sync.username,stay:state.sync.stay,lastSync:state.sync.lastSync});}
function loadSyncSettings(){
 const saved=sessionStore.loadSettings();
 state.sync.serverUrl=saved.serverUrl||'';
 state.sync.username=saved.username||'';
 state.sync.stay=!!saved.stay;
 state.sync.lastSync=saved.lastSync||null;
 state.sync.token=sessionStore.loadToken();
 $('syncServerUrl').value=state.sync.serverUrl;
 $('syncUsername').value=state.sync.username;
 $('staySignedIn').checked=state.sync.stay;
 if(state.sync.token&&state.sync.username)setSyncStatus(`Signed in as ${state.sync.username}. Enter the passphrase and sync to unlock encrypted records.${state.sync.lastSync?' Last sync: '+new Date(state.sync.lastSync).toLocaleString()+'.':''}`);
 else setSyncStatus(state.sync.serverUrl?'Server URL saved. Create an account or sign in to sync. Local-only use still works.':'Not signed in. Local saves stay on this device.');
}
function requireSyncUrl(){
 const url=PersonaTraceSync.normalizeServerUrl($('syncServerUrl').value||state.sync.serverUrl);
 state.sync.serverUrl=url;$('syncServerUrl').value=url;persistSyncSettings();return url;
}
function requirePassphrase(){
 const pass=$('syncPassphrase').value;
 if(pass.length<10)throw Error('Use a passphrase of at least 10 characters.');
 return pass;
}
function clearSyncSecrets(){$('syncPassphrase').value='';$('syncPassphraseConfirm').value='';$('newSyncPassphrase').value='';$('newSyncPassphraseConfirm').value='';hidePasswords(['syncPassphrase','syncPassphraseConfirm'],'toggleSyncPassphrase');updatePassHint('syncPassphrase','syncPassHint');}
function tombstoneKey(item){return item.store+':'+item.recordId;}
async function applyRemoteSnapshot(pulled){
 const tombstones=await PersonaTraceStore.all('tombstones');
 const dead=new Set(tombstones.map(tombstoneKey));
 for(const item of pulled.tombstones||[]){
  if(!item?.store||!item?.id)continue;
  dead.add(item.store+':'+item.id);
  await PersonaTraceStore.tombstone(item.store,item.id);
  await PersonaTraceStore.remove(item.store,item.id);
 }
 const merge=(local,remote)=>PersonaTraceSync.mergeByIdPreferNewer(local,remote,PersonaTraceBackup.mergeById);
 const cases=merge(await PersonaTraceStore.all('cases'),pulled.cases).filter(item=>!dead.has('cases:'+item.id));
 const runs=merge(await PersonaTraceStore.all('runs'),pulled.runs).filter(item=>!dead.has('runs:'+item.id));
 for(const item of cases)await PersonaTraceStore.put('cases',item);
 for(const item of runs)await PersonaTraceStore.put('runs',item);
 await syncStorage();
}
async function unlockSync(){
 const serverUrl=requireSyncUrl();
 const username=PersonaTraceSync.validateUsername($('syncUsername').value||state.sync.username);
 if(state.sync.token&&state.sync.encKey&&state.sync.username===username)return;
 const passphrase=requirePassphrase();
 const signed=await PersonaTraceSync.signIn({serverUrl,username,passphrase});
 state.sync.username=username;state.sync.token=signed.token;state.sync.encKey=signed.encKey;state.sync.maxRecordBytes=signed.maxRecordBytes||state.sync.maxRecordBytes;state.sync.stay=$('staySignedIn').checked;
 sessionStore.saveToken(signed.token,state.sync.stay);persistSyncSettings();
}
async function runSync(){
 await unlockSync();
 const ctx={serverUrl:state.sync.serverUrl,token:state.sync.token,encKey:state.sync.encKey,maxRecordBytes:state.sync.maxRecordBytes};
 let pulled=await PersonaTraceSync.pullAll(ctx);
 await applyRemoteSnapshot(pulled);
 const snapshot=async()=>({cases:await PersonaTraceStore.all('cases'),runs:await PersonaTraceStore.all('runs'),tombstones:(await PersonaTraceStore.all('tombstones')).map(item=>({store:item.store,id:item.recordId,deletedAt:item.deletedAt}))});
 try{await PersonaTraceSync.pushSnapshot({...ctx,...await snapshot()});}
 catch(err){
  if(err.status!==409)throw err;
  pulled=await PersonaTraceSync.pullAll(ctx);
  await applyRemoteSnapshot(pulled);
  await PersonaTraceSync.pushSnapshot({...ctx,...await snapshot()});
 }
 state.sync.lastSync=new Date().toISOString();persistSyncSettings();
 setSyncStatus(`Last sync: ${new Date(state.sync.lastSync).toLocaleString()} as ${state.sync.username}.`);
}
$('saveSyncUrl').onclick=()=>{try{if(!$('syncServerUrl').value.trim()){state.sync.serverUrl='';persistSyncSettings();setSyncStatus('Sync server URL cleared. The app is local-only.');toast('Sync server URL cleared.');return;}requireSyncUrl();setSyncStatus('Sync server URL saved. Accounts remain optional.');toast('Sync server URL saved.');}catch(e){toast(e.message);}};
$('syncSignUp').onclick=async()=>{try{const serverUrl=requireSyncUrl();const username=PersonaTraceSync.validateUsername($('syncUsername').value);const passphrase=requirePassphrase();if(passphrase!==$('syncPassphraseConfirm').value)throw Error('Passphrase confirmation does not match.');if(PersonaTraceCrypto.passphraseStrength(passphrase)==='weak'&&!confirm('This passphrase looks easy to guess. Continue anyway?'))return;if(!confirm('Create an optional encrypted sync account? If you forget this passphrase, synced data cannot be recovered.'))return;const created=await PersonaTraceSync.signUp({serverUrl,username,passphrase});state.sync.username=username;state.sync.token=created.token;state.sync.encKey=created.encKey;state.sync.maxRecordBytes=created.maxRecordBytes||state.sync.maxRecordBytes;state.sync.stay=$('staySignedIn').checked;sessionStore.saveToken(created.token,state.sync.stay);persistSyncSettings();clearSyncSecrets();setSyncStatus(`Account created for ${username}. Use Sync now to upload encrypted scenarios and runs.`);toast('Account created. The passphrase is not stored.');}catch(e){toast(e.message);}};
$('syncSignIn').onclick=async()=>{try{await unlockSync();clearSyncSecrets();setSyncStatus(`Signed in as ${state.sync.username}. Use Sync now to push and pull encrypted records.`);toast('Signed in. The passphrase is not stored.');}catch(e){toast(e.message);}};
$('syncNow').onclick=async()=>{const btn=$('syncNow');btn.disabled=true;try{await runSync();clearSyncSecrets();toast('Encrypted sync complete.');}catch(e){setSyncStatus(`Sync failed: ${e.message}`);toast(e.message);}finally{btn.disabled=false;}};
$('syncSignOut').onclick=async()=>{try{if(state.sync.token&&state.sync.serverUrl)await PersonaTraceSync.signOut({serverUrl:state.sync.serverUrl,token:state.sync.token});}catch{}state.sync.token='';state.sync.encKey=null;sessionStore.clearToken();persistSyncSettings();clearSyncSecrets();setSyncStatus('Signed out. Local data is unchanged.');toast('Signed out.');};
$('syncChangePassphrase').onclick=async()=>{try{const oldPassphrase=requirePassphrase();await unlockSync();const next=$('newSyncPassphrase').value;if(next.length<10)throw Error('Use a new passphrase of at least 10 characters.');if(next!==$('newSyncPassphraseConfirm').value)throw Error('New passphrase confirmation does not match.');if(!confirm('Change the account passphrase and re-encrypt synced records? The old passphrase will stop working.'))return;const changed=await PersonaTraceSync.changePassphrase({serverUrl:state.sync.serverUrl,token:state.sync.token,username:state.sync.username,oldPassphrase,newPassphrase:next});state.sync.encKey=changed.encKey;clearSyncSecrets();setSyncStatus('Passphrase changed. Synced records were re-encrypted on this device.');toast('Passphrase changed. Store the new passphrase somewhere safe.');}catch(e){toast(e.message);}};
$('syncDeleteAccount').onclick=async()=>{try{if(!confirm('Delete this sync account and all encrypted records on the server? Local browser data is not deleted.'))return;await unlockSync();await PersonaTraceSync.deleteAccount({serverUrl:state.sync.serverUrl,token:state.sync.token});state.sync.token='';state.sync.encKey=null;sessionStore.clearToken();persistSyncSettings();clearSyncSecrets();setSyncStatus('Account deleted on the server. Local data is unchanged.');toast('Account deleted.');}catch(e){toast(e.message);}};
window.addEventListener('beforeunload',event=>{if(!isDirty())return;event.preventDefault();event.returnValue='';});
// Do not auto-persist user text. Site load only reads explicitly saved local records.
requestPersist();
syncStorage();
loadSyncSettings();
})();
