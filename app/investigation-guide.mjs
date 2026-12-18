/* Non-spoiling, optional next-step cues. Uses ONLY player-visible case records.
 * Never reads the private case solution or invents a mandatory linear path.
 */
import {availableRecords,isAvailable} from './engine.mjs';

/* Progress counts the WHOLE authored archive, not only currently retrieved files.
 * Deliberately reveal only remaining record counts, never their identities/contents.
 * Reviewing all records is never a requirement for solving a case. */
export function archiveReviewProgress(pack,state){
 const available=availableRecords(pack,state);
 const accessed=new Set(available.map(r=>r.id));
 const reviewed=new Set(state.opened.filter(id=>accessed.has(id))).size;
 return {reviewed,available:available.length,totalRecords:pack.records.length,
   undiscovered:pack.records.length-available.length,retrieved:state.retrieved.length};
}

export function nextInvestigationStep(pack,state){
 const available=availableRecords(pack,state);
 const unread=available.filter(r=>!state.opened.includes(r.id));
 const stats=archiveReviewProgress(pack,state);
 if(state.solved)return {kind:'complete',label:'View your detective badge',description:'Case closed. Your achievement is recorded on your investigator profile.',action:'navigate',id:'profile',...stats};
 if(unread.length){
  const fresh=unread[0];
  return {kind:'unread',label:stats.reviewed?'Read the next document':'Read your first document',
   description:stats.reviewed?'There is still an accessible file you have not reviewed. Choose any order you prefer.':'Start with an original case file. Follow its referenced records when something catches your attention.',
   action:'open',id:fresh.id,recordTitle:fresh.title,...stats};
 }
 // Use a source the player already opened. Its reference becomes visible only on open.
 const link=available.find(r=>state.opened.includes(r.id)&&
  (r.references||[]).some(id=>!isAvailable(pack,state,id)));
 if(link)return {kind:'reference',label:'Follow a document reference',description:'A report you read cites an archival file you have not retrieved. Reopen the report to follow that lead.',action:'open',id:link.id,recordTitle:link.title,...stats};
 if(pack.records.some(r=>r.access==='discoverable'&&!isAvailable(pack,state,r.id)))
  return {kind:'index',label:'Search the archived records index',description:'Search for a name, event, or subject mentioned in a report you read. The index is inside the Evidence screen.',action:'navigate',id:'archive',...stats};
 return {kind:'conclude',label:'Review your case conclusion',description:'You can organize your evidence, take notes, or try a supported deduction. A conclusion is never required until you are ready.',action:'navigate',id:'accuse',...stats};
}
