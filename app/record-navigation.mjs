/* Presentation only: stable record navigation and explicit reading-position reset. */
const esc=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
export function renderRecordToolbar(ids,currentId,reviewFromConclusion=false){
 const position=ids.indexOf(currentId),previous=position>0?ids[position-1]:null,next=position>=0&&position<ids.length-1?ids[position+1]:null;
 const movement=(direction,target,arrow,label)=>`<button type="button" class="record-move record-${direction}" data-action="record${label}" ${target?`data-id="${esc(target)}"`:'disabled'} aria-label="${label} evidence record"><span aria-hidden="true">${arrow}</span><span class="record-move-label"> ${label}</span></button>`;
 return `<div class="record-toolbar${reviewFromConclusion?' record-toolbar--review':''}" role="navigation" aria-label="Evidence document navigation"><button type="button" class="primary record-back" data-action="closeRecord" aria-label="Return to evidence list">← Evidence List</button>${reviewFromConclusion?'<button type="button" class="primary record-return" data-action="returnConclusion">Back to Conclusion</button>':''}<span class="caption record-count" aria-label="Record ${position+1} of ${ids.length}"><span class="record-count-label">Record </span>${position+1} / ${ids.length}</span>${movement('previous',previous,'←','Previous')}${movement('next',next,'→','Next')}</div>`;
}
export function scrollRecordToStart(root){
 // Target the non-sticky panel, not the sticky toolbar which may already be visible.
 const panel=root?.querySelector?.('.record-detail-panel');if(typeof panel?.scrollIntoView!=='function')return false;
 try{panel.scrollIntoView({block:'start',inline:'nearest',behavior:'instant'});return true}catch{return false}
}
