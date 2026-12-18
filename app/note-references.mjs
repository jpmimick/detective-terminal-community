/* Read-only link projection from ordinary private note text. No new save schema.
 * Only exact bracketed IDs of available, already reviewed records become links. */
import {reviewedSources} from './evidence-board.mjs';
export function referencedNotes(pack,state){
 const byId=new Map(reviewedSources(pack,state).map(r=>[r.id,r])),seen=new Set(),out=[];
 for(const match of String(state?.notes??'').matchAll(/\[([^\[\]\r\n]{1,80})\]/g)){
  const id=match[1];if(!seen.has(id)&&byId.has(id)){seen.add(id);out.push(byId.get(id))}
 }
 return out;
}
export function appendNoteReference(pack,state,id){
 if(!reviewedSources(pack,state).some(r=>r.id===id))throw Error('Review this record before linking it in your notes.');
 const notes=String(state.notes??'');if(referencedNotes(pack,state).some(r=>r.id===id))return notes;
 return notes+(notes&&!notes.endsWith('\n')?'\n':'')+'['+id+']';
}
