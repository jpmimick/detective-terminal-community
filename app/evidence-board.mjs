/**
 * View-only investigation board support. There is no solution data here.
 * A comparison requires two DISTINCT actual documents the player opened.
 */
import {isAvailable,availableCrossChecks} from './engine.mjs';
export const THREAD_COLORS=Object.freeze({
 red:'#f68d84',blue:'#80c6ed',green:'#9cdaa3'
});
export function reviewedSources(pack,state){
  return (pack?.records||[]).filter(r=>state?.opened?.includes(r.id)&&isAvailable(pack,state,r.id));
}
export function compareOpenedSources(pack,state,a,b){
  if(!a||!b||a===b)throw Error('Choose two different reviewed documents to compare.');
  const sources=reviewedSources(pack,state);
  const first=sources.find(r=>r.id===a),second=sources.find(r=>r.id===b);
  if(!first||!second)throw Error('Both sources must be opened and reviewed before comparing.');
  return Object.freeze({first,second});
}
export function safeBoardThreads(pack,state){
  const pins=new Set((state?.pins||[]).filter(id=>isAvailable(pack,state,id)));
  const known=new Set((pack?.records||[]).map(r=>r.id));
  return (state?.threads||[]).filter(t=>t&&known.has(t.a)&&known.has(t.b)&&t.a!==t.b&&pins.has(t.a)&&pins.has(t.b)&&Object.hasOwn(THREAD_COLORS,t.color));
}

/** Resolve only a currently unlocked, authored comparison; never trust arbitrary IDs from UI. */
export function compareReviewedCrossCheck(pack,state,id){
 const check=availableCrossChecks(pack,state).find(c=>c.id===id);
 if(!check)throw Error('Review both records before opening this comparison.');
 return compareOpenedSources(pack,state,...check.recordIds);
}
