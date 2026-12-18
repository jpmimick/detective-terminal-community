/* Optional onboarding and lead overview. Only public catalog metadata and already
 * opened records are used. No truth, hidden record titles, or persistent data writes. */
import {availableRecords,leadsFor} from './engine.mjs';
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
export function recommendFirstCase(cards,{hasStarted=()=>false,earned=[]}={}){
 if(earned.length||cards.some(c=>hasStarted(c.id)))return null;
 return cards.filter(c=>c.access==='free'&&Number.isFinite(c.estimatedMinutes)&&c.estimatedMinutes>0)
  .sort((a,b)=>Number(b.installed)-Number(a.installed)||a.estimatedMinutes-b.estimatedMinutes||a.id.localeCompare(b.id))[0]??null;
}
export function pendingReferenceSources(pack,state){
 return availableRecords(pack,state).filter(r=>state.opened.includes(r.id)).map(r=>({id:r.id,title:r.title,count:new Set(leadsFor(pack,state,r.id).map(x=>x.id)).size})).filter(r=>r.count>0);
}
export function renderFirstCaseCard(card,busy=false){
 if(!card)return '';
 return `<section class="investigation-next first-case-card" aria-label="Suggested first investigation"><div class="investigation-next-info"><span class="next-step-kicker">SUGGESTED FIRST CASE</span><h3>${esc(card.title)}</h3><p>About ${esc(card.estimatedMinutes)} minutes · Free · Play offline once installed.</p>${card.collection==='seasonal'||card.tone==='supernatural'?`<div class="case-genre-label">${card.collection==='seasonal'?'<span class="pill">Seasonal Special</span>':''}${card.tone==='supernatural'?'<span class="pill">Supernatural fiction</span>':''}</div>`:''}<span class="caption">Your first case is your choice. No timer, and no required tutorial.</span></div><button class="primary" data-action="quickStartCase" data-id="${esc(card.id)}" ${busy?'disabled':''}>${card.installed?'Begin Investigation':'Install &amp; Begin'}</button></section>`;
}
export function renderPendingReferences(pack,state){
 const rows=pendingReferenceSources(pack,state);if(!rows.length)return '';
 return `<details class="pending-leads" aria-label="Unfollowed document references"><summary>Unfollowed references · ${rows.length} reviewed ${rows.length===1?'source':'sources'}</summary><p class="hint">Return to a document you have already read to follow its references. These are optional leads, not required tasks.</p>${rows.map(r=>`<div class="pending-lead-row"><div><strong>${esc(r.title)}</strong><small class="caption">${esc(r.id)} · ${r.count} unretrieved ${r.count===1?'reference':'references'}</small></div><button class="small" data-action="reviewLead" data-id="${esc(r.id)}">Review Source</button></div>`).join('')}</details>`;
}
