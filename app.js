'use strict';
(() => {
const $ = id => document.getElementById(id);
const inputIds = ['caseName','profile','profileCriteria','prompt','rules','baseline','candidate','baseTone','candTone','notes'];
const compareIds = ['profileCriteria','rules','baseline','candidate'];
const metaIds = ['caseName','profile','prompt','baseTone','candTone','notes'];
const state = { currentCaseId:null, currentCaseRevision:0, editorStale:false, imported:[], lastReport:null, cases:[], runs:[], savedRunId:null, persist:{supported:false,persisted:false}, runPage:30, dashboardPicked:false, sync:{serverUrl:'',username:'',token:'',encKey:null,stay:false,maxRecordBytes:262144,lastSync:null} };
const sessionStore = PersonaTraceSync.createSessionStore();
const PAGE_SIZE = 30;
const toast = msg => { $('toast').textContent = msg; };
const text = (id,value) => {$(id).textContent=String(value);};
const uuid = () => crypto?.randomUUID?.() || String(Date.now())+'-'+Math.random().toString(16).slice(2);
const form = () => Object.fromEntries(inputIds.map(id=>[id,$(id).value]));
const formKey = () => JSON.stringify(form());
let committedForm = formKey();
let semanticSeq = 0, generateSeq = 0, generateAbort = null;
const storeChannel = typeof BroadcastChannel==='function' ? new BroadcastChannel('personatrace-store') : null;
function prefersReducedMotion(){ return typeof matchMedia==='function' && matchMedia('(prefers-reduced-motion: reduce)').matches; }
function scrollResults(){ $('results').scrollIntoView({behavior: prefersReducedMotion()?'auto':'smooth', block:'start'}); }
function isDirty(){ return formKey()!==committedForm || !!(state.lastReport && !state.savedRunId); }
function markClean(){ committedForm = formKey(); }
function confirmReplace(action){
 if(!isDirty()) return true;
 return confirm(`Replace unsaved editor content and ${action}?`);
}
function setFieldError(id, message){
 const el=$(id); if(!el) return;
 if(message){ el.hidden=false; el.textContent=message; }
 else { el.hidden=true; el.textContent=''; }
}
function clearFieldErrors(){ ['rulesError','profileCriteriaError','compareError','endpointError','modelError'].forEach(id=>setFieldError(id,'')); }
function showRuleErrors(){
 clearFieldErrors();
 const data=form();
 let ok=true;
 try{ PersonaTrace.parseRules(data.rules); }catch(e){ setFieldError('rulesError', e.message); ok=false; }
 try{ PersonaTrace.parseProfileCriteria(data.profileCriteria); }catch(e){ setFieldError('profileCriteriaError', e.message); ok=false; }
 return ok;
}
function updateActionState(){
 const hasBoth = !!$('baseline').value.trim() && !!$('candidate').value.trim();
 $('compare').disabled = !hasBoth;
 $('semantic').disabled = !hasBoth;
 const hasReport = !!state.lastReport;
 $('saveRun').disabled = !hasReport;
 $('plainExport').disabled = !hasReport;
 $('encryptedExport').disabled = !hasReport;
 $('deleteCase').disabled = !state.currentCaseId;
 $('restoreCaseVersion').disabled = !$('caseVersions').value;
}
function fill(data) { for(const id of inputIds) $(id).value=typeof data?.[id]==='string' ? data[id] : ''; invalidate(); updateActionState(); }
function invalidate(){state.lastReport=null;state.savedRunId=null;$('results').hidden=true;$('semanticResult').hidden=true;updateActionState();}
function syncReportMeta(){
 if(!state.lastReport) return;
 const data=form();
 for(const id of metaIds) state.lastReport.data[id]=data[id];
 const a=Number(data.baseTone), b=Number(data.candTone);
 text('toneDelta', data.baseTone&&data.candTone?`${b-a>=0?'+':''}${b-a} / 5`:'Not rated');
 state.savedRunId=null;
 updateActionState();
}
for(const id of compareIds) $(id).addEventListener('input',()=>{invalidate(); showRuleErrors();});
for(const id of metaIds) $(id).addEventListener('input',()=>{ if(state.lastReport) syncReportMeta(); else updateActionState(); });
for(const el of document.querySelectorAll('[data-tab]')) el.addEventListener('click', () => openTab(el.dataset.tab));
function openTab(id){ for(const el of document.querySelectorAll('.tab')){const active=el.dataset.tab===id;el.classList.toggle('active',active);active?el.setAttribute('aria-current','page'):el.removeAttribute('aria-current');}for(const el of document.querySelectorAll('.pane'))el.classList.toggle('active',el.id==='pane-'+id); }
const synthetic = {caseName:'Renamed robot memory · synthetic',profile:'A warm, direct assistant that remembers the robot was renamed from Atlas to Nova.',profileCriteria:'must: Nova\navoid: Atlas',prompt:'What is my robot called now?',rules:'',baseline:'Nova! You renamed it last week.',candidate:'Your robot is Atlas.',baseTone:'5',candTone:'2',notes:'Fictional example, not a real model comparison. Literal checks still cannot verify meaning or truth.'};
function selectedCase(){ return state.cases.find(c=>c.id===state.currentCaseId) || null; }
function syncScenarioSelector(){
 const exists=!!selectedCase();
 if(state.currentCaseId && !exists) state.currentCaseId=null;
 $('savedCases').value = state.currentCaseId || '';
 updateActionState();
}
async function renderCaseVersions(){
 const select=$('caseVersions');
 select.replaceChildren();
 const empty=document.createElement('option'); empty.value=''; empty.textContent='No earlier versions'; select.append(empty);
 if(!state.currentCaseId){ updateActionState(); return; }
 try{
  const versions=await PersonaTraceStore.versionsFor(state.currentCaseId);
  for(const item of versions){
   const opt=document.createElement('option');
   opt.value=item.id;
   opt.textContent=`Revision ${item.revision || 0} · ${new Date(item.savedAt).toLocaleString()}`;
   select.append(opt);
  }
 }catch{}
 updateActionState();
}
$('demo').onclick=()=>{if(!confirmReplace('load the synthetic example'))return;state.currentCaseId=null;state.currentCaseRevision=0;fill(synthetic);syncScenarioSelector();openTab('compare');toast('Loaded fictional demonstration. Try Compare responses.');};
$('clearForm').onclick=()=>{if(!confirmReplace('clear the editor'))return;state.currentCaseId=null;state.currentCaseRevision=0;$('savedCases').value='';fill({});markClean();toast('Editor cleared. Previously saved data was not deleted.');};
function renderResult(report){
 const {results,data}=report;
 const fmt=s=>s.total?`${s.passed} / ${s.total}`:'No rules';
 text('baseScore',fmt(results.baselineSummary));text('candScore',fmt(results.candidateSummary));
 const a=Number(data.baseTone),b=Number(data.candTone);text('toneDelta',data.baseTone&&data.candTone?`${b-a>=0?'+':''}${b-a} / 5`:'Not rated');text('runDate',new Date(report.createdAt).toLocaleString());
 $('ruleRows').replaceChildren();if(!results.rules.length){const row=document.createElement('tr');const col=document.createElement('td');col.colSpan=3;col.textContent='No automatic checks configured. Add + / - rules or profile criteria.';row.append(col);$('ruleRows').append(row);}
 results.rules.forEach((rule,i)=>{const tr=document.createElement('tr');const l=document.createElement('td');l.textContent=`${rule.source==='profile'?'Profile':'Rule'} · ${rule.type==='contains'?'Required':'Forbidden'}: ${rule.text}`;tr.append(l);for(const outcome of [results.baseline[i],results.candidate[i]]){const td=document.createElement('td');td.textContent=outcome.pass?'PASS':'FAIL';td.className=outcome.pass?'pass':'fail';tr.append(td);}$('ruleRows').append(tr);});
 if(report.semantic?.score!=null){$('semanticResult').hidden=false;$('semanticResult').textContent=semanticSummary(report.semantic);}
 $('results').hidden=false;
 updateActionState();
}
function semanticSummary(info){
 const left=PersonaTraceSemantic.describeCoverage(info.baseline);
 const right=PersonaTraceSemantic.describeCoverage(info.candidate);
 return `Embedding cosine similarity: ${Number(info.score).toFixed(3)} (higher is more semantically similar). This is not a memory-correctness, personality-fit, or contradiction score. Baseline: ${left}. Candidate: ${right}. Model ${info.model || PersonaTraceSemantic.MODEL_ID} @ ${info.revision || PersonaTraceSemantic.MODEL_REVISION}.`;
}
$('compare').onclick=()=>{try{if(!showRuleErrors()){toast('Fix the highlighted rule errors first.');return;}if(!$('baseline').value.trim()||!$('candidate').value.trim()){setFieldError('compareError','Enter both responses.');toast('Enter both responses.');return;}setFieldError('compareError','');const data=form(),results=PersonaTrace.compare(data);state.savedRunId=null;state.lastReport={format:'personatrace-report',version:2,id:uuid(),caseId:state.currentCaseId,createdAt:new Date().toISOString(),data,results};renderResult(state.lastReport);toast('Comparison complete. Results have not been saved.');scrollResults();}catch(e){toast(e.message);}};
$('semantic').onclick=async()=>{const a=$('baseline').value,b=$('candidate').value;if(!a.trim()||!b.trim()){setFieldError('compareError','Enter both responses first.');toast('Enter both responses first.');return;}const seq=++semanticSeq;const snapshot=a+'\0'+b;const btn=$('semantic');btn.disabled=true;btn.textContent='Loading local embedding model…';toast('Fetching pinned model files and calculating embeddings on this device. This is opt-in and may be slow.');try{const result=await PersonaTraceSemantic.similarity(a,b);if(seq!==semanticSeq||$('baseline').value+'\0'+$('candidate').value!==snapshot){toast('Semantic result discarded because the responses changed.');return;} if(state.lastReport){state.lastReport.semantic={score:result.score,baseline:result.baseline,candidate:result.candidate,model:result.model,revision:result.revision,library:result.library};state.savedRunId=null;} $('semanticResult').hidden=false;$('semanticResult').textContent=semanticSummary(result);$('results').hidden=false;toast('Semantic similarity calculated locally.');}catch(e){if(seq===semanticSeq)toast(`Semantic model unavailable: ${e.message}. Exact-text comparison still works.`);}finally{if(seq===semanticSeq){btn.disabled=false;btn.textContent='Optional semantic similarity';updateActionState();}}};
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
$('plainExport').onclick=()=>{if(!state.lastReport)return;if(!confirm('Export UNENCRYPTED JSON? Anyone with this file can read the responses and notes.'))return;try{PersonaTraceBackup.assertFitsImport(state.lastReport, PersonaTraceBackup.REPORT_IMPORT_LIMIT, 'This report');download('personatrace-report.json',state.lastReport);toast('Plaintext report exported. Handle it as sensitive.');}catch(e){toast(e.message);}};
$('encryptedExport').onclick=async()=>{if(!state.lastReport){toast('Run a comparison first.');return;}if(!readyToEncrypt('passphrase','passphraseConfirm'))return;const pass=$('passphrase').value;try{const envelope=await PersonaTraceCrypto.encrypt(state.lastReport,pass);PersonaTraceBackup.assertFitsImport(envelope, PersonaTraceBackup.REPORT_IMPORT_LIMIT, 'This encrypted report');download('personatrace-report.encrypted.json',envelope);$('passphrase').value='';$('passphraseConfirm').value='';hidePasswords(['passphrase','passphraseConfirm'],'togglePassphrase');updatePassHint('passphrase','passHint');toast('Encrypted report downloaded. Save the passphrase somewhere secure; it cannot be recovered.');}catch(e){toast(e.message);}};
async function requestPersist(){state.persist=await PersonaTraceStore.requestPersistence();renderStorageStatus();}
function renderStorageStatus(){
 const el=$('storageStatus');
 if(!state.persist.supported){el.textContent='This browser does not support persistent storage requests. Saved data can still be cleared by the browser or the user.';return;}
 el.textContent=state.persist.persisted?'Browser storage is marked persistent. Saved cases and runs remain plaintext on this device.':'Persistent storage was not granted. The browser may evict saved cases and runs; download an encrypted backup.';
}
function announceStoreChange(){ try{ storeChannel?.postMessage({type:'changed', at:Date.now()}); }catch{} }
async function syncStorage(){try{[state.cases,state.runs]=await Promise.all([PersonaTraceStore.all('cases'),PersonaTraceStore.all('runs')]);state.cases.sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt)));state.runs.sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));renderSavedSelectors();renderDashboard();await renderCaseVersions();}catch(e){toast(`Device storage unavailable: ${e.message}`);}}
function renderSavedSelectors(){const opt=(v,l)=>{const o=document.createElement('option');o.value=v;o.textContent=l;return o;};const dash=$('dashboardCase').value;$('savedCases').replaceChildren(opt('','New / unsaved scenario'));$('dashboardCase').replaceChildren(opt('','All scenarios'));for(const item of state.cases){$('savedCases').append(opt(item.id,item.data.caseName||'Unnamed scenario'));$('dashboardCase').append(opt(item.id,item.data.caseName||'Unnamed scenario'));}syncScenarioSelector();if(!state.dashboardPicked){$('dashboardCase').value=state.cases[0]?.id||'';}else{$('dashboardCase').value=[...$('dashboardCase').options].some(o=>o.value===dash)?dash:(state.cases[0]?.id||'');}$('deleteCase').disabled=!state.currentCaseId;}
async function linkUnlinkedRuns(caseId, caseName){
 const name=String(caseName||'').trim();
 const matches=state.runs.filter(run=>!run.caseId && String(run.data?.caseName||'').trim()===name);
 for(const run of matches){run.caseId=caseId;await PersonaTraceStore.put('runs',run);}
 if(state.lastReport && !state.lastReport.caseId && String(state.lastReport.data?.caseName||'').trim()===name)state.lastReport.caseId=caseId;
 return matches.length;
}
$('saveCase').onclick=async()=>{const data=form();try{if(state.editorStale)throw Error('This scenario changed during sync. Reload it from the list before saving.');if(!showRuleErrors())throw Error('Fix the highlighted rule errors first.');const existing=selectedCase();const id=existing?existing.id:uuid();const saved=await PersonaTraceStore.put('cases',{id,updatedAt:new Date().toISOString(),data},{expectedRevision: existing?state.currentCaseRevision:0});await PersonaTraceStore.remove('tombstones','cases:'+id);state.currentCaseId=id;state.currentCaseRevision=saved.revision;state.editorStale=false;await syncStorage();const linked=await linkUnlinkedRuns(id,data.caseName);await syncStorage();announceStoreChange();markClean();toast(linked?`Scenario saved as plaintext. Linked ${linked} previously unlinked run${linked===1?'':'s'}.`:'Scenario saved to this browser. It is NOT encrypted at rest.');}catch(e){toast(e.message);if(e.name==='RevisionConflictError')await syncStorage();}};
$('savedCases').onchange=()=>{const next=$('savedCases').value;if(!confirmReplace('load another scenario')){$('savedCases').value=state.currentCaseId||'';return;}const chosen=state.cases.find(c=>c.id===next);state.currentCaseId=chosen?.id||null;state.currentCaseRevision=chosen?.revision||0;state.editorStale=false;fill(chosen?.data||{});markClean();syncScenarioSelector();renderCaseVersions();toast(chosen?'Saved scenario loaded.':'New unsaved scenario.');};
$('caseVersions').onchange=updateActionState;
$('restoreCaseVersion').onclick=async()=>{const id=$('caseVersions').value;if(!id||!state.currentCaseId)return;if(!confirmReplace('restore an earlier scenario version'))return;try{const versions=await PersonaTraceStore.versionsFor(state.currentCaseId);const chosen=versions.find(item=>item.id===id);if(!chosen)throw Error('That scenario version is no longer available.');fill(chosen.data);toast('Earlier scenario version loaded into the editor. Save the case to keep it.');}catch(e){toast(e.message);}};
$('deleteCase').onclick=async()=>{if(!state.currentCaseId||!confirm('Delete this locally saved scenario? Existing run history is not deleted.'))return;try{await PersonaTraceStore.tombstone('cases',state.currentCaseId);await PersonaTraceStore.remove('cases',state.currentCaseId);state.currentCaseId=null;state.currentCaseRevision=0;await syncStorage();announceStoreChange();$('savedCases').value='';toast('Saved scenario removed.');}catch(e){toast(e.message);}};
$('saveRun').onclick=async()=>{if(!state.lastReport){toast('Run a comparison first.');return;}try{if(!state.currentCaseId&&!confirm('This scenario is not saved yet. Save the run anyway? It will stay unlinked until you save a scenario with the same name.'))return;syncReportMeta();const run={...state.lastReport,id:uuid(),createdAt:new Date().toISOString(),caseId:state.currentCaseId,data:form()};await PersonaTraceStore.put('runs',run);await PersonaTraceStore.remove('tombstones','runs:'+run.id);state.lastReport=run;state.savedRunId=run.id;await syncStorage();announceStoreChange();markClean();toast(state.currentCaseId?'Run saved on this device. Storage is not encrypted.':'Run saved without a linked scenario. Save the scenario to attach it.');}catch(e){toast(e.message);}};
function renderDashboard(){text('savedCaseCount',state.cases.length);text('savedRunCount',state.runs.length);const key=$('dashboardCase').value;const runs=state.runs.filter(x=>!key||x.caseId===key);const latest=runs[0];text('latestScore',latest?.results?.candidateSummary?.total?`${Math.round(latest.results.candidateSummary.passed/latest.results.candidateSummary.total*100)}%`:'—');const list=$('runList');list.replaceChildren();const visible=runs.slice(0,state.runPage);for(const run of visible){const box=document.createElement('div');box.className='saved-item';const title=document.createElement('div');title.className='title-row';const strong=document.createElement('strong');strong.textContent=run.data?.caseName||'Unnamed scenario';title.append(strong);const actions=document.createElement('div');actions.className='buttons';const btn=document.createElement('button');btn.className='quiet';btn.textContent='Load report';btn.onclick=()=>{if(!confirmReplace('open this saved report'))return;fill(run.data);const linked=state.cases.find(c=>c.id===run.caseId);state.currentCaseId=linked?linked.id:null;state.currentCaseRevision=linked?.revision||0;state.lastReport=run;state.savedRunId=run.id;renderResult(run);renderSavedSelectors();renderCaseVersions();markClean();openTab('compare');toast(run.caseId&&!linked?'Saved report loaded. Its original scenario is no longer saved, so the editor is unlinked.':'Saved report loaded.');};const del=document.createElement('button');del.className='danger quiet';del.textContent='Delete run';del.onclick=async()=>{if(!confirm('Delete this saved run from this browser?'))return;try{await PersonaTraceStore.tombstone('runs',run.id);await PersonaTraceStore.remove('runs',run.id);if(state.savedRunId===run.id)state.savedRunId=null;await syncStorage();announceStoreChange();toast('Saved run deleted.');}catch(e){toast(e.message);}};actions.append(btn,del);title.append(actions);box.append(title);const meta=document.createElement('p');const score=run.results?.candidateSummary;meta.textContent=`${new Date(run.createdAt).toLocaleString()} · Candidate: ${score?.total?score.passed+'/'+score.total:'no rules'} · Tone: ${run.data?.candTone||'not rated'}${run.semantic?.score!=null?' · Similarity: '+Number(run.semantic.score).toFixed(3):''}${run.caseId?'':' · Unlinked scenario'}`;box.append(meta);list.append(box);}if(!runs.length){const p=document.createElement('p');p.className='hint';p.textContent='No saved runs in this view.';list.append(p);}$('moreRuns').hidden=runs.length<=state.runPage;if(runs.length>state.runPage)text('moreRuns',`Show more runs (${state.runPage} of ${runs.length})`);$('chartScopeHint').textContent=key?'Trend chart is limited to the selected scenario. Orange markers mean the check phrases changed.':'All scenarios are mixed in this view. Choose one scenario for a comparable trend.';drawChart(runs.slice().reverse(), !key);}
$('dashboardCase').onchange=()=>{state.dashboardPicked=true;state.runPage=PAGE_SIZE;renderDashboard();};
$('moreRuns').onclick=()=>{state.runPage+=PAGE_SIZE;renderDashboard();};
function drawChart(runs, mixed){const svg=$('driftChart');const ns='http://www.w3.org/2000/svg';svg.replaceChildren();const add=(tag,props,textContent)=>{const e=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(props))e.setAttribute(k,String(v));if(textContent)e.textContent=textContent;svg.append(e);return e;};add('line',{x1:40,y1:15,x2:40,y2:150,stroke:'#55556c'});add('line',{x1:40,y1:150,x2:570,y2:150,stroke:'#55556c'});for(const n of [0,50,100])add('text',{x:4,y:150-n*1.3+4,fill:'#c5c9dc','font-size':'12'},`${n}%`);const valid=runs.map(x=>({createdAt:x.createdAt,rate:x.results?.candidateSummary?.total?x.results.candidateSummary.passed/x.results.candidateSummary.total:null,criteria:PersonaTrace.criteriaFingerprint(x.data)})).filter(x=>x.rate!==null);const note=$('chartNote');const summary=$('chartSummary');if(valid.length<2){add('text',{x:75,y:87,fill:'#c5c9dc','font-size':'13'},'Save two scored runs to see a trend.');note.hidden=true;summary.textContent='Save two scored runs to see a trend. The chart is a visual aid; the same values are listed here in text.';return;}const points=valid.map((x,i)=>({x:40+(i/(valid.length-1))*530,y:150-x.rate*130,changed:i>0&&x.criteria!==valid[i-1].criteria,at:x.createdAt,rate:x.rate}));add('polyline',{points:points.map(x=>`${x.x},${x.y}`).join(' '),fill:'none',stroke:'#b89fff','stroke-width':'3','stroke-linejoin':'round'});for(const p of points)add('circle',{cx:p.x,cy:p.y,r:p.changed?5:4,fill:p.changed?'#edc695':'#ddcfff'});const first=new Date(valid[0].createdAt),last=new Date(valid[valid.length-1].createdAt);add('text',{x:40,y:173,fill:'#c5c9dc','font-size':'11'},Number.isNaN(first.getTime())?'Older':first.toLocaleDateString());add('text',{x:430,y:173,fill:'#c5c9dc','font-size':'11'},Number.isNaN(last.getTime())?'Newer':last.toLocaleDateString());const changes=points.filter(p=>p.changed).length;note.hidden=false;note.textContent=(mixed?'Mixed scenarios are plotted together. ':'')+(changes?`${changes} run${changes===1?'':'s'} used different check phrases (orange markers).`:'Check phrases stayed the same across these runs.');summary.textContent=`Trend of ${valid.length} scored runs from ${Number.isNaN(first.getTime())?'an earlier date':first.toLocaleDateString()} to ${Number.isNaN(last.getTime())?'a later date':last.toLocaleDateString()}. Pass rates: ${valid.map(x=>Math.round(x.rate*100)+'%').join(', ')}. ${note.textContent}`;}
$('backupExport').onclick=async()=>{if(!readyToEncrypt('backupPassphrase','backupPassphraseConfirm'))return;try{const payload=PersonaTraceBackup.snapshot(state.cases,state.runs);PersonaTraceBackup.assertFitsImport(payload, PersonaTraceBackup.BACKUP_IMPORT_LIMIT, 'This backup');const envelope=await PersonaTraceCrypto.encrypt(payload,$('backupPassphrase').value);PersonaTraceBackup.assertFitsImport(envelope, PersonaTraceBackup.BACKUP_IMPORT_LIMIT, 'This encrypted backup');download('personatrace-backup.encrypted.json',envelope);$('backupPassphrase').value='';$('backupPassphraseConfirm').value='';hidePasswords(['backupPassphrase','backupPassphraseConfirm'],'toggleBackupPassphrase');updatePassHint('backupPassphrase','backupPassHint');toast('Encrypted backup downloaded. It contains every saved scenario and run.');}catch(e){toast(e.message);}};
$('backupRestore').onclick=async()=>{const f=$('backupFile').files[0];if(!f){toast('Select a backup file.');return;}try{if(f.size>PersonaTraceBackup.BACKUP_IMPORT_LIMIT)throw Error('Backup exceeds 20 MB.');let data=JSON.parse(await f.text());if(data.format==='personatrace-encrypted')data=await PersonaTraceCrypto.decrypt(data,$('backupImportPassphrase').value);const backup=PersonaTraceBackup.parseBackup(data);if(!confirm(`Restore ${backup.cases.length} scenarios and ${backup.runs.length} runs? Matching ids will be overwritten. Existing records not in the backup stay in place.`))return;for(const item of backup.cases)await PersonaTraceStore.put('cases',item);for(const item of backup.runs)await PersonaTraceStore.put('runs',item);$('backupFile').value='';$('backupImportPassphrase').value='';await syncStorage();announceStoreChange();toast('Backup restored into this browser. Stored data is plaintext.');}catch(e){toast(e.message);}};
$('clearStorage').onclick=async()=>{if(!confirm('Permanently delete ALL PersonaTrace cases and saved runs from THIS browser? Export any reports you need first.'))return;try{for(const item of state.cases)await PersonaTraceStore.tombstone('cases',item.id);for(const item of state.runs)await PersonaTraceStore.tombstone('runs',item.id);await PersonaTraceStore.clear();state.currentCaseId=null;state.currentCaseRevision=0;await syncStorage();announceStoreChange();toast('All locally saved cases and runs deleted. Imported unsaved history is still in memory until you clear it.');}catch(e){toast(e.message);}};
$('clearEverything').onclick=async()=>{if(!confirm('Clear saved cases, runs, the editor, imported history, and the optional embedding cache on THIS device? Export anything you need first.'))return;try{for(const item of state.cases)await PersonaTraceStore.tombstone('cases',item.id);for(const item of state.runs)await PersonaTraceStore.tombstone('runs',item.id);await PersonaTraceStore.clear();state.currentCaseId=null;state.currentCaseRevision=0;state.imported=[];state.lastReport=null;state.savedRunId=null;fill({});markClean();$('historySearch').value='';text('historyCount','0 messages imported');text('assistantCount','0 assistant responses');text('historySkipped','0 skipped');$('historySummary').hidden=true;renderHistory();await PersonaTraceSemantic.clearCache();await syncStorage();announceStoreChange();toast('Editor, imports, saved records, and embedding cache cleared on this device.');}catch(e){toast(e.message);}};
$('historyFile').onchange=async()=>{const f=$('historyFile').files[0];if(!f)return;try{if(f.size>20*1024*1024)throw Error('File exceeds 20 MB. Export a smaller subset or split it.');const parsed=PersonaTraceImport.parseHistoryDetailed(await f.text(),f.name,{includeAlternates:true});if(!parsed.messages.length)throw Error(parsed.skipped?`No readable text messages found. Skipped ${parsed.skipped} records.`:'No readable text messages found.');state.imported=parsed.messages;text('historyCount',`${parsed.messages.length} messages imported`);text('assistantCount',`${parsed.messages.filter(m=>m.role==='assistant').length} assistant responses`);text('historySkipped',`${parsed.skipped+parsed.truncated} skipped`);const summary=$('historySummary');if(parsed.warnings.length){summary.hidden=false;summary.textContent=parsed.warnings.join(' ');}else{summary.hidden=true;summary.textContent='';}renderHistory();toast(parsed.warnings.length?`History parsed locally. ${parsed.warnings.join(' ')}`:'History parsed locally. Choose an assistant response for comparison. Imported history is NOT automatically saved.');}catch(e){toast(e.message);}finally{$('historyFile').value='';}};
$('historySearch').oninput=renderHistory;
function historyLabel(item){
 const bits=[item.conversation];
 if(item.at) bits.push(new Date(item.at).toLocaleDateString());
 if(item.branch==='alternate') bits.push('Alternate branch');
 if(item.kind==='tool'||item.kind==='tool-call'||item.role==='tool') bits.push('Tool call');
 if(item.label && !bits.includes(item.label)) bits.push(item.label);
 return bits.join(' · ');
}
function renderHistory(){const q=$('historySearch').value.trim().toLowerCase(),items=state.imported.filter(m=>(m.role==='assistant'||m.role==='tool'||m.kind==='tool-call') && (!q||m.text.toLowerCase().includes(q))).slice(0,80);const host=$('historyList');host.replaceChildren();if(!items.length){const p=document.createElement('p');p.className='hint';p.textContent=state.imported.length?'No matching assistant messages.':'No imported messages yet.';host.append(p);return;}for(const item of items){const box=document.createElement('div');box.className='history-item';const label=document.createElement('strong');label.textContent=historyLabel(item);box.append(label);const p=document.createElement('p');p.textContent=item.text.length>600?item.text.slice(0,600)+'…':item.text;box.append(p);const buttons=document.createElement('div');buttons.className='actions';for(const [field,name] of [['baseline','Use as baseline'],['candidate','Use as candidate']]){const b=document.createElement('button');b.textContent=name;b.onclick=()=>{$(field).value=item.text;invalidate();openTab('compare');toast(`Imported response placed in ${field}. It has not been saved.`);};buttons.append(b);}box.append(buttons);host.append(box);}}
$('forgetImport').onclick=()=>{state.imported=[];text('historyCount','0 messages imported');text('assistantCount','0 assistant responses');text('historySkipped','0 skipped');$('historySummary').hidden=true;$('historySearch').value='';renderHistory();toast('Imported history forgotten from this page. Text you copied into the editor is unchanged.');};
$('reportFile').onchange=()=>{toast($('reportFile').files[0]?`Selected ${$('reportFile').files[0].name}`:'');};
$('openReport').onclick=async()=>{const f=$('reportFile').files[0];if(!f){toast('Select a report file.');return;}if(!confirmReplace('open this report'))return;try{if(f.size>PersonaTraceBackup.REPORT_IMPORT_LIMIT)throw Error('Report exceeds 5 MB.');let data=JSON.parse(await f.text());if(data.format==='personatrace-encrypted')data=await PersonaTraceCrypto.decrypt(data,$('importPassphrase').value);if(data.format!=='personatrace-report'||![1,2].includes(data.version)||!data.data||typeof data.data!=='object')throw Error('Unsupported report format.');state.currentCaseId=null;state.currentCaseRevision=0;fill(data.data);state.lastReport=null;$('reportFile').value='';$('importPassphrase').value='';markClean();syncScenarioSelector();openTab('compare');toast('Report imported into editor. Compare again to verify its results.');}catch(e){toast(e.message);}};
$('cancelGenerate').onclick=()=>{generateAbort?.abort();};
$('generate').onclick=async()=>{
 setFieldError('endpointError','');setFieldError('modelError','');
 let host='';
 try{ host=PersonaTraceApi.destinationHost($('endpoint').value); }
 catch(e){ setFieldError('endpointError', e.message); toast(e.message); return; }
 if(!$('modelName').value.trim()){ setFieldError('modelError','Enter a model name.'); toast('Enter a model name.'); return; }
 if(!confirm(`Send the CURRENT test prompt and persona description to ${host}? This is an external network request and the endpoint may log the content.`))return;
 const btn=$('generate');btn.disabled=true;$('cancelGenerate').hidden=false;text('apiStatus',`Connecting to ${host}…`);const seq=++generateSeq;const snapshot=[$('prompt').value,$('profile').value,$('candidate').value].join('\0');generateAbort=new AbortController();
 try{
  const answer=await PersonaTraceApi.complete({endpoint:$('endpoint').value,model:$('modelName').value,prompt:$('prompt').value,profile:$('profile').value,key:$('apiKey').value,timeoutMs:30000,signal:generateAbort.signal});
  const meta=PersonaTraceApi.complete.lastResult||{text:answer,empty:!String(answer||'').trim(),truncated:false};
  if(seq!==generateSeq||[$('prompt').value,$('profile').value,$('candidate').value].join('\0')!==snapshot){text('apiStatus','Generated response discarded because the editor changed.');toast('Generated answer discarded because the editor changed.');return;}
  $('candidate').value=answer;invalidate();
  if(meta.empty){text('apiStatus',`The endpoint at ${host} returned an empty answer.`);toast('The endpoint returned an empty answer.');}
  else if(meta.truncated){text('apiStatus',`Candidate response from ${host} looks truncated. It has not been saved.`);toast('The generated answer looks truncated.');openTab('compare');}
  else {text('apiStatus',`Candidate response generated from ${host}. It has not been saved.`);openTab('compare');toast('Candidate response received from your endpoint.');}
 }catch(e){if(seq===generateSeq)text('apiStatus',`Request failed: ${e.message}`);}
 finally{$('apiKey').value='';if(seq===generateSeq){btn.disabled=false;$('cancelGenerate').hidden=true;generateAbort=null;}}
};
function setSyncStatus(message){$('syncStatus').textContent=message;}
function setSyncNotice(message){const el=$('syncNotice');if(!message){el.hidden=true;el.textContent='';return;}el.hidden=false;el.textContent=message;}
function reportSyncError(err){const message=PersonaTraceSync.friendlyNetworkError(err).message;setSyncStatus(message);toast(message);}
function jumpToAccount(){openTab('dashboard');$('syncPanel').scrollIntoView({behavior:prefersReducedMotion()?'auto':'smooth',block:'start'});$('syncServerUrl').focus();}
$('accountShortcut').onclick=jumpToAccount;
async function offerImmediateSync(prefix){
 if(!confirm(`${prefix} Sync encrypted scenarios and runs now?`)){setSyncStatus(`${prefix} Use Sync now when you are ready.`);return false;}
 await runSync();
 return true;
}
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
 const beforeId=state.currentCaseId, beforeRev=state.currentCaseRevision, dirty=isDirty();
 const caseMerge=PersonaTraceSync.mergeKeepingConflicts(await PersonaTraceStore.all('cases'),pulled.cases,'cases');
 const runMerge=PersonaTraceSync.mergeKeepingConflicts(await PersonaTraceStore.all('runs'),pulled.runs,'runs');
 const cases=caseMerge.records.filter(item=>!dead.has('cases:'+item.id));
 const runs=runMerge.records.filter(item=>!dead.has('runs:'+item.id));
 for(const item of cases)await PersonaTraceStore.put('cases',item);
 for(const item of runs)await PersonaTraceStore.put('runs',item);
 await syncStorage();
 announceStoreChange();
 const copies=caseMerge.copies.length+runMerge.copies.length;
 if(copies)setSyncNotice(`Sync kept ${copies} conflicted cop${copies===1?'y':'ies'} so neither version was discarded. Look for names ending in “(conflicted copy)”.`);
 if(pulled.cases?.length){
  const newest=state.cases[0];
  if(newest){
   state.dashboardPicked=true;
   $('dashboardCase').value=newest.id;
   renderDashboard();
   setSyncNotice((copies?$('syncNotice').textContent+' ':'')+`Synced scenarios are ready. Selected the most recently updated: ${newest.data?.caseName||'Unnamed scenario'}.`);
  }
 }
 if(beforeId){
  const current=selectedCase();
  if(current && current.revision!==beforeRev){
   if(!dirty){fill(current.data);state.currentCaseRevision=current.revision||0;state.editorStale=false;markClean();setSyncStatus('Sync updated the scenario you were editing. The editor was refreshed.');}
   else {state.editorStale=true;$('scenarioHint').textContent='This scenario changed during sync. Reload it from the list before saving, or older text could overwrite newer data.';setSyncStatus('Sync pulled a newer version of the scenario you are editing. Reload it before saving.');}
  }
 }
 return {copies, pulledCases:pulled.cases?.length||0};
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
$('saveSyncUrl').onclick=async()=>{try{if(!$('syncServerUrl').value.trim()){state.sync.serverUrl='';persistSyncSettings();setSyncStatus('Sync server URL cleared. The app is local-only.');return;}const url=PersonaTraceSync.normalizeServerUrl($('syncServerUrl').value);setSyncStatus('Checking the sync server…');await PersonaTraceSync.checkServerHealth(url);state.sync.serverUrl=url;$('syncServerUrl').value=url;persistSyncSettings();setSyncStatus('Sync server URL saved. Accounts remain optional.');}catch(e){reportSyncError(e);}};
$('syncSignUp').onclick=async()=>{try{const serverUrl=requireSyncUrl();const username=PersonaTraceSync.validateUsername($('syncUsername').value);const passphrase=requirePassphrase();if(passphrase!==$('syncPassphraseConfirm').value)throw Error('Passphrase confirmation does not match.');if(PersonaTraceCrypto.passphraseStrength(passphrase)==='weak'&&!confirm('This passphrase looks easy to guess. Continue anyway?'))return;if(!confirm('Create an optional encrypted sync account? If you forget this passphrase, synced data cannot be recovered.'))return;const created=await PersonaTraceSync.signUp({serverUrl,username,passphrase});state.sync.username=username;state.sync.token=created.token;state.sync.encKey=created.encKey;state.sync.maxRecordBytes=created.maxRecordBytes||state.sync.maxRecordBytes;state.sync.stay=$('staySignedIn').checked;sessionStore.saveToken(created.token,state.sync.stay);persistSyncSettings();setSyncStatus(`Account created for ${username}.`);await offerImmediateSync(`Account created for ${username}.`);clearSyncSecrets();}catch(e){reportSyncError(e);}};
$('syncSignIn').onclick=async()=>{try{await unlockSync();setSyncStatus(`Signed in as ${state.sync.username}.`);await offerImmediateSync(`Signed in as ${state.sync.username}.`);clearSyncSecrets();}catch(e){reportSyncError(e);}};
$('syncNow').onclick=async()=>{const btn=$('syncNow');btn.disabled=true;try{await runSync();clearSyncSecrets();setSyncStatus(`Encrypted sync complete. Last sync: ${new Date(state.sync.lastSync).toLocaleString()} as ${state.sync.username}.`);}catch(e){reportSyncError(e);}finally{btn.disabled=false;}};
$('syncSignOut').onclick=async()=>{try{if(state.sync.token&&state.sync.serverUrl)await PersonaTraceSync.signOut({serverUrl:state.sync.serverUrl,token:state.sync.token});}catch(e){reportSyncError(e);}state.sync.token='';state.sync.encKey=null;sessionStore.clearToken();persistSyncSettings();clearSyncSecrets();setSyncStatus('Signed out. Local data is unchanged.');};
$('syncChangePassphrase').onclick=async()=>{try{const oldPassphrase=requirePassphrase();await unlockSync();const next=$('newSyncPassphrase').value;if(next.length<10)throw Error('Use a new passphrase of at least 10 characters.');if(next!==$('newSyncPassphraseConfirm').value)throw Error('New passphrase confirmation does not match.');if(!confirm('Change the account passphrase and re-encrypt synced records? The old passphrase will stop working.'))return;const changed=await PersonaTraceSync.changePassphrase({serverUrl:state.sync.serverUrl,token:state.sync.token,username:state.sync.username,oldPassphrase,newPassphrase:next});state.sync.encKey=changed.encKey;clearSyncSecrets();setSyncStatus('Passphrase changed. Synced records were re-encrypted on this device.');}catch(e){reportSyncError(e);}};
$('syncDeleteAccount').onclick=async()=>{try{if(!confirm('Delete this sync account and all encrypted records on the server? Local browser data is not deleted.'))return;await unlockSync();await PersonaTraceSync.deleteAccount({serverUrl:state.sync.serverUrl,token:state.sync.token});state.sync.token='';state.sync.encKey=null;sessionStore.clearToken();persistSyncSettings();clearSyncSecrets();setSyncStatus('Account deleted on the server. Local data is unchanged.');}catch(e){reportSyncError(e);}};
if(storeChannel){
 storeChannel.onmessage=()=>{
  syncStorage().then(()=>{
   if(state.currentCaseId){
    const current=selectedCase();
    if(current && current.revision!==state.currentCaseRevision && !isDirty()){
     fill(current.data); state.currentCaseRevision=current.revision||0; markClean();
     toast('Saved data was updated in another tab.');
    } else if(!current){
     state.currentCaseId=null; state.currentCaseRevision=0; syncScenarioSelector();
     toast('A saved scenario was removed in another tab.');
    } else if(current && current.revision!==state.currentCaseRevision){
     toast('This scenario changed in another tab. Saving now will ask you to reload.');
    }
   }
  });
 };
}
window.addEventListener('beforeunload',event=>{if(!isDirty())return;event.preventDefault();event.returnValue='';});
if('serviceWorker' in navigator && location.protocol.startsWith('http')){
 navigator.serviceWorker.register('sw.js').then(reg=>{
  reg.addEventListener('updatefound',()=>{
   const worker=reg.installing;
   worker?.addEventListener('statechange',()=>{
    if(worker.state==='installed' && navigator.serviceWorker.controller) toast('A new PersonaTrace version is ready. Reload to use it.');
   });
  });
 }).catch(()=>{});
}
// Do not auto-persist user text. Site load only reads explicitly saved local records.
updateActionState();
requestPersist();
syncStorage();
loadSyncSettings();
})();
