/* Detective Terminal — data-driven cold-case engine, alpha 0.1.
 * Case truth is loaded only for final verdict checks, never used for discoveries.
 * All mutations return new state; caller is responsible for persistence.
 */
export const SCHEMA_VERSION = 1;
const unique = xs => [...new Set(xs)];
const present = (xs,x) => xs.includes(x);
const clone = data => JSON.parse(JSON.stringify(data));
const normalized = x => String(x ?? '').trim().toLocaleLowerCase('en-US');
const recById = (pack,id) => pack.records.find(x=>x.id===id);
const personById = (pack,id) => pack.people.find(x=>x.id===id);
const placeById = (pack,id) => pack.locations.find(x=>x.id===id);
export const ALL_TYPES=['report','photo','forensic','interview','digital','physical','correspondence'];

// Each path is an AND group; one complete path (OR) proves a deduction.
 // Legacy anyOf rules remain compatible with older authored cases.
function proofPaths(rule){
  if(Array.isArray(rule.paths))return rule.paths.map(path=>Array.isArray(path?.allOf)?path.allOf:[]);
  if(Array.isArray(rule.anyOf))return rule.anyOf.map(id=>[id]);
  return [];
}
export function validatePack(pack, truth=null){
  const errors=[];
  const checkUnique=(items,label)=>{const ids=items.map(i=>i.id);if(ids.length!==new Set(ids).size)errors.push(`${label}: duplicate IDs`);for(const i of items)if(!i.id||!i.name&&!i.title&&!i.label)errors.push(`${label}: entry without id/name`)};
  if(!pack||typeof pack!=='object')return ['Case must be an object'];
  if(!pack.id||!pack.title||!pack.briefing)errors.push('Case requires id, title and briefing');
  for(const a of ['people','locations','records','questions'])if(!Array.isArray(pack[a]))errors.push(`Missing ${a} array`);
  if(errors.length)return errors;
  checkUnique(pack.people,'People');checkUnique(pack.locations,'Locations');checkUnique(pack.records,'Records');checkUnique(pack.questions,'Questions');
  // Case-authored comparisons become visible only after BOTH primary sources were read.
  if(pack.crossChecks!==undefined){
    if(!Array.isArray(pack.crossChecks))errors.push('Cross-checks must be an array');
    else {
      checkUnique(pack.crossChecks,'Cross-checks');
      for(const c of pack.crossChecks){
        if(!['conflict','corroboration','limitation'].includes(c.kind))errors.push(`Invalid cross-check kind: ${c.id}`);
        if(!c.label||!c.prompt)errors.push(`Cross-check ${c.id} requires a label and neutral comparison prompt`);
        if(!Array.isArray(c.recordIds)||c.recordIds.length!==2||new Set(c.recordIds).size!==2)errors.push(`Cross-check ${c.id} must compare two distinct records`);
        for(const id of c.recordIds||[])if(!pack.records.some(r=>r.id===id))errors.push(`Unknown cross-check record ${id} in ${c.id}`);
      }
    }
  }
  if(!pack.records.some(r=>r.access==='starting'))errors.push('No starting evidence');
  const people=new Set(pack.people.map(x=>x.id)), places=new Set(pack.locations.map(x=>x.id)), records=new Set(pack.records.map(x=>x.id));
  for(const p of pack.people){
    if(!p.role)errors.push(`Person ${p.id} needs a role`);
    const imageFields=['portraitThumb','portraitFull'];
    for(const field of imageFields){
      const value=p[field];
      if(value!==undefined&&(typeof value!=='string'||!/^\.\/assets\/[a-z0-9/_-]+\.(?:png|jpe?g|webp)$/i.test(value))){
        errors.push(`Person ${p.id}: ${field} must be a packaged local image path`);
      }
    }
    if((p.portraitThumb||p.portraitFull)&&(!p.portraitAlt||typeof p.portraitAlt!=='string'||!p.portraitAlt.trim())){
      errors.push(`Person ${p.id}: portrait requires accessible alt text`);
    }
    if(p.portraitCaption!==undefined&&(typeof p.portraitCaption!=='string'||p.portraitCaption.length>240)){
      errors.push(`Person ${p.id}: invalid portrait caption`);
    }
  }
  for(const r of pack.records){
    if(r.evidenceImage!==undefined){
      if(typeof r.evidenceImage!=='string'||!/^\.\/assets\/[a-z0-9/_-]+\.(?:png|jpe?g|webp)$/i.test(r.evidenceImage))
        errors.push(`Record ${r.id}: evidenceImage must be a packaged local image path`);
      if(typeof r.evidenceAlt!=='string'||!r.evidenceAlt.trim())
        errors.push(`Record ${r.id}: evidenceImage requires accessible alt text`);
    }
    if(r.evidenceCaption!==undefined&&(typeof r.evidenceCaption!=='string'||r.evidenceCaption.length>240))
      errors.push(`Record ${r.id}: invalid image caption`);
    if(!['starting','discoverable'].includes(r.access))errors.push(`Invalid access: ${r.id}`);
    if(!ALL_TYPES.includes(r.type))errors.push(`Invalid record type: ${r.id}`);
    if(!r.title||!r.body||!r.source)errors.push(`Incomplete record: ${r.id}`);
    for(const id of r.personIds||[])if(!people.has(id))errors.push(`Unknown person ${id} in ${r.id}`);
    for(const id of r.locationIds||[])if(!places.has(id))errors.push(`Unknown location ${id} in ${r.id}`);
    for(const id of r.references||[])if(!records.has(id)||id===r.id)errors.push(`Invalid reference ${id} in ${r.id}`);
    for(const term of r.indexTerms||[])if(!term.trim())errors.push(`Empty index term in ${r.id}`);
    if(r.access==='discoverable'&&!Array.isArray(r.indexTerms)&&!pack.records.some(a=>a.references?.includes(r.id)))errors.push(`Record ${r.id} has no discovery route`);
  }
  // Timeline claims must always point to actual archive sources, not unsupported author text.
  if(pack.timeline!==undefined){
    if(!Array.isArray(pack.timeline))errors.push('Timeline must be an array');
    else {
      checkUnique(pack.timeline,'Timeline');
      for(const event of pack.timeline){
        if(typeof event.at!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(event.at)||!Number.isFinite(Date.parse(event.at)))errors.push(`Invalid timeline timestamp in ${event.id}`);
        if(!event.label||typeof event.label!=='string')errors.push(`Timeline event ${event.id} needs a label`);
        if(!records.has(event.sourceId))errors.push(`Unknown timeline source ${event.sourceId} in ${event.id}`);
        if(!['statement','system','recording','report','forensic','inference'].includes(event.kind))errors.push(`Invalid timeline kind in ${event.id}`);
      }
    }
  }
  // Starting archive must reach every discoverable record via references OR intentional search indexes.
  const reachable=new Set(pack.records.filter(r=>r.access==='starting').map(r=>r.id));
  let changed=true;
  while(changed){changed=false;for(const r of pack.records.filter(r=>reachable.has(r.id)))for(const ref of r.references||[])if(!reachable.has(ref)){reachable.add(ref);changed=true;}}
  for(const r of pack.records)if(!reachable.has(r.id)&&!(r.indexTerms||[]).length)errors.push(`Unreachable record: ${r.id}`);
  if(truth){
    for(const q of pack.questions){
      if(!Array.isArray(q.options)||q.options.length<2)errors.push(`Question ${q.id} needs options`);
      const keys=q.options.map(o=>o.id);
      if(keys.length!==new Set(keys).size)errors.push(`Duplicate option in ${q.id}`);
      if(!keys.includes(truth.answers?.[q.id]))errors.push(`Missing solution answer for ${q.id}`);
    }
    const proofRules=truth.proofRules||[];
    for(const rule of proofRules) {
      if(!pack.questions.some(q=>q.id===rule.questionId))errors.push(`Invalid proof question ${rule.questionId}`);
      const paths=proofPaths(rule);
      if(!paths.length)errors.push(`No proof evidence for ${rule.questionId}`);
      for(const ids of paths){
        if(!ids.length||ids.some(id=>typeof id!=='string'))errors.push(`Invalid evidence path for ${rule.questionId}`);
        if(ids.length!==new Set(ids).size)errors.push(`Repeated evidence in proof path for ${rule.questionId}`);
        for(const id of ids)if(!records.has(id))errors.push(`Unknown proof record ${id}`);
      }
    }
    if(proofRules.length!==pack.questions.length||new Set(proofRules.map(r=>r.questionId)).size!==pack.questions.length)errors.push('Require one distinct proof rule per question');
  }
  return errors;
}

export function initialState(pack){
  const errors=validatePack(pack);if(errors.length)throw Error(errors.join('; '));
  return {schema:SCHEMA_VERSION,caseId:pack.id, startedAt:new Date().toISOString(),
    retrieved:[],opened:[],bookmarks:[],folders:[],filed:{},pins:[],threads:[],
    notes:'',personMarks:{},timelineNotes:'',answers:{},cited:[],lastView:'overview',lastRecordId:null,
    solved:false,submitted:0};
}
function update(s,field,value){return {...s,[field]:value};}
export function availableRecords(pack,s){return pack.records.filter(r=>r.access==='starting'||present(s.retrieved,r.id));}
export function isAvailable(pack,s,id){const r=recById(pack,id);return !!r&&(r.access==='starting'||present(s.retrieved,id));}
export function findIndexMatches(pack,s,q){
  const query=normalized(q);if(query.length<3)return [];
  return pack.records.filter(r=>!isAvailable(pack,s,r.id)&&(r.indexTerms||[]).some(term=>normalized(term).includes(query)||query.includes(normalized(term))));
}
export function leadsFor(pack,s,sourceId){
  if(!isAvailable(pack,s,sourceId))return [];
  return (recById(pack,sourceId).references||[]).map(id=>recById(pack,id)).filter(r=>r&&!isAvailable(pack,s,r.id));
}
export function retrieve(pack,s,id,via={kind:'reference',sourceId:null,query:null}){
  const record=recById(pack,id);
  if(!record)throw Error('Unknown archived record');
  if(isAvailable(pack,s,id))return s;
  const linked=via.kind==='reference'&&leadsFor(pack,s,via.sourceId).some(r=>r.id===id);
  const indexed=via.kind==='index'&&findIndexMatches(pack,s,via.query).some(r=>r.id===id);
  if(!linked&&!indexed)throw Error('Record not yet discoverable by this path');
  return {...s,retrieved:unique([...s.retrieved,id])};
}
export function availableCrossChecks(pack,s){
  return (pack.crossChecks||[]).filter(c=>c.recordIds.every(id=>present(s.opened,id)));
}
export function openRecord(pack,s,id){if(!isAvailable(pack,s,id))throw Error('Record unavailable');return {...s,opened:unique([...s.opened,id]),lastRecordId:id,lastView:'record'};}
export function toggleBookmark(pack,s,id){if(!isAvailable(pack,s,id))throw Error('Unknown evidence');return update(s,'bookmarks',present(s.bookmarks,id)?s.bookmarks.filter(x=>x!==id):[...s.bookmarks,id]);}
export function togglePin(pack,s,id){if(!isAvailable(pack,s,id))throw Error('Unknown evidence');return {...s,pins:present(s.pins,id)?s.pins.filter(x=>x!==id):[...s.pins,id],threads:present(s.pins,id)?s.threads.filter(t=>t.a!==id&&t.b!==id):s.threads};}
export function linkPinned(s,a,b,color='red'){
  if(a===b||!present(s.pins,a)||!present(s.pins,b))throw Error('Pin two distinct records first');
  const pair=[a,b].sort();if(s.threads.some(t=>t.a===pair[0]&&t.b===pair[1]&&t.color===color))return s;
  return update(s,'threads',[...s.threads,{a:pair[0],b:pair[1],color}]);
}
export function unlinkPinned(s,a,b,color){return update(s,'threads',s.threads.filter(t=>!(t.a===a&&t.b===b||t.a===b&&t.b===a)||color&&t.color!==color));}
export function createFolder(s,name,color='#C7A56A',description=''){
  const n=name.trim();if(!n)throw Error('Enter a folder name');
  if(normalized(n)==='unsorted'||s.folders.some(f=>normalized(f.name)===normalized(n)))throw Error('Folder already exists');
  const next=Math.max(0,...s.folders.map(f=>Number(f.id.slice(2))||0))+1;
  return update(s,'folders',[...s.folders,{id:`f-${next}`,name:n,color,description:description.trim()}]);
}
export function editFolder(s,id,patch){
  const target=s.folders.find(f=>f.id===id);if(!target)throw Error('Folder not found');
  const n=(patch.name??target.name).trim();if(!n||normalized(n)==='unsorted'||s.folders.some(f=>f.id!==id&&normalized(f.name)===normalized(n)))throw Error('Invalid folder name');
  return update(s,'folders',s.folders.map(f=>f.id===id?{...f,...patch,name:n}:f));
}
export function fileRecord(pack,s,recordId,folderId){
  if(!isAvailable(pack,s,recordId))throw Error('File not accessible');
  if(folderId!=='unsorted'&&!s.folders.some(f=>f.id===folderId))throw Error('Unknown folder');
  const filed={...s.filed};if(folderId==='unsorted')delete filed[recordId];else filed[recordId]=folderId;
  return update(s,'filed',filed);
}
export function deleteFolder(s,id){
  if(!s.folders.some(f=>f.id===id))throw Error('Cannot delete protected or unknown folder');
  const filed={...s.filed};for(const k in filed)if(filed[k]===id)delete filed[k];
  return {...s,folders:s.folders.filter(f=>f.id!==id),filed};
}
export function searchRecords(pack,s,{q='',type='all',bookmarked=false,sort='id',folder='all'}={}){
  const search=normalized(q);
  const results=availableRecords(pack,s).filter(r=>(type==='all'||r.type===type)&&(!bookmarked||present(s.bookmarks,r.id))&&
    (folder==='all'||(s.filed[r.id]||'unsorted')===folder)&&
    (!search||[r.id,r.title,r.body,r.source,r.type,...(r.tags||[])].some(v=>normalized(v).includes(search))));
  return [...results].sort((a,b)=>sort==='az'?a.title.localeCompare(b.title):sort==='za'?b.title.localeCompare(a.title):a.id.localeCompare(b.id));
}
export function setAnswer(pack,s,questionId,optionId){
  const q=pack.questions.find(x=>x.id===questionId);
  if(!q||!q.options.some(o=>o.id===optionId))throw Error('Invalid deduction option');
  return {...s,answers:{...s.answers,[questionId]:optionId}};
}
export function setCited(pack,s,ids){
  const items=unique(ids);if(items.some(id=>!isAvailable(pack,s,id)))throw Error('Cannot cite unretrieved evidence');
  return update(s,'cited',items);
}
/** Optional challenge: cites must be reviewed, cover every author's proof path,
 * and meet the case threshold. This never gates basic case completion.
 * It can be earned after the case is already closed without resetting progress.
 */
export function evaluateEvidenceChallenge(pack,s,truth){
  const check=validatePack(pack,truth);if(check.length)throw Error(check.join('; '));
  if(!pack.questions.every(q=>s.answers?.[q.id]===truth.answers[q.id]))return false;
  const citedRead=new Set((s.cited||[]).filter(id=>(s.opened||[]).includes(id)));
  const enough=citedRead.size >= (truth.minEvidence||3);
  const coverage=(truth.proofRules||[]).every(rule=>
    proofPaths(rule).some(path=>path.length>0&&path.every(id=>citedRead.has(id)))
  );
  return enough&&coverage;
}
export function evaluateVerdict(pack,s,truth){
  const check=validatePack(pack,truth);if(check.length)throw Error(check.join('; '));
  const selected=pack.questions.every(q=>s.answers?.[q.id]);
  if(!selected)return {solved:false,evidenceChallenge:false,message:'Complete each deduction before submitting.',state:s};
  const correct=pack.questions.every(q=>s.answers[q.id]===truth.answers[q.id]);
  const solved=correct; // Correct answer is the ONLY case-completion requirement.
  const evidenceChallenge=correct&&evaluateEvidenceChallenge(pack,s,truth);
  const state={...s,solved:Boolean(s.solved||solved),submitted:s.submitted+1};
  return {solved,evidenceChallenge,state,message:solved?truth.reconstruction:'The review board has not accepted this reconstruction. Re-examine your deductions. The correct selections have not been disclosed.'};
}
export function summary(pack,s){return {caseId:s.caseId,totalRecords:pack.records.length,available:availableRecords(pack,s).length,retrieved:s.retrieved.length,bookmarked:s.bookmarks.length,opened:s.opened.length,solved:s.solved};}
export function exportSave(s){return JSON.stringify({product:'detective-terminal',format:1,state:s},null,2);}
export function restoreSave(pack,text){
  const raw=JSON.parse(text),v=raw?.state;
  if(raw.product!=='detective-terminal'||raw.format!==1||!v||v.schema!==SCHEMA_VERSION||v.caseId!==pack.id)throw Error('Backup is incompatible with this case/version');
  const allowed=new Set(pack.records.map(r=>r.id));const people=new Set(pack.people.map(p=>p.id));
  const folders=Array.isArray(v.folders)?v.folders.filter(f=>f&&typeof f.id==='string'&&typeof f.name==='string'&&f.id!=='unsorted'):[];
  const ids=new Set(folders.map(f=>f.id));
  const valid=(xs)=>Array.isArray(xs)?unique(xs.filter(id=>allowed.has(id))):[];
  const retrieved=valid(v.retrieved).filter(id=>recById(pack,id).access==='discoverable');
  const available=new Set([...pack.records.filter(r=>r.access==='starting').map(r=>r.id),...retrieved]);
  const validAvailable=(xs)=>valid(xs).filter(id=>available.has(id));
  const pins=validAvailable(v.pins);
  const answers={};for(const q of pack.questions)if(q.options.some(o=>o.id===v.answers?.[q.id]))answers[q.id]=v.answers[q.id];
  const filed={};for(const [k,f] of Object.entries(v.filed||{}))if(available.has(k)&&ids.has(f))filed[k]=f;
  return {...initialState(pack),startedAt:v.startedAt||new Date().toISOString(),retrieved,opened:validAvailable(v.opened),bookmarks:validAvailable(v.bookmarks),
    folders,filed,pins,threads:Array.isArray(v.threads)?v.threads.filter(t=>t&&pins.includes(t.a)&&pins.includes(t.b)&&t.a!==t.b&&typeof t.color==='string'):[],
    notes:String(v.notes||''),personMarks:Object.fromEntries(Object.entries(v.personMarks||{}).filter(([id,mark])=>people.has(id)&&['unresolved','possible','doubtful','excluded'].includes(mark))),
    timelineNotes:String(v.timelineNotes||''),answers,cited:validAvailable(v.cited),lastView:String(v.lastView||'overview'),
    lastRecordId:available.has(v.lastRecordId)?v.lastRecordId:null,solved:Boolean(v.solved),submitted:Number(v.submitted)||0};
}
export function relevantRecords(pack,s,category,id){return availableRecords(pack,s).filter(r=>(category==='person'?r.personIds||[]:r.locationIds||[]).includes(id));}
export function minimalPerson(pack,s,id){const p=personById(pack,id);if(!p)return null;return {...p,records:relevantRecords(pack,s,'person',id).map(r=>r.id)};}
export function minimalPlace(pack,s,id){const p=placeById(pack,id);if(!p)return null;return {...p,records:relevantRecords(pack,s,'location',id).map(r=>r.id)};}