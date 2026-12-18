// Local game achievements only. Neither store entitlement nor an official credential.
import {reviewedSources,safeBoardThreads} from './evidence-board.mjs';
const definitions=[
 {id:'platform_first_lead',label:'First Lead',description:'Review your first archive document.'},
 {id:'platform_field_notebook',label:'Field Notebook',description:'Save a substantive investigation or timeline note.'},
 {id:'platform_connection',label:'Making Connections',description:'Connect two reviewed evidence records on the board.',reward:{id:'border_platform_analyst',type:'border',label:'Evidence Analyst Frame'}},
 {id:'platform_first_closure',label:'First Case Closed',description:'Complete your first investigation.'},
 {id:'platform_proof',label:'Evidence Specialist',description:'Complete an optional supporting-evidence challenge.'},
 {id:'platform_three_cases',label:'Seasoned Detective',description:'Close three distinct investigations.'},
 {id:'platform_archive_complete',label:'Archive Complete',description:'Review the entire archive of an investigation.',secret:true}
];
export const PLATFORM_ACHIEVEMENTS=Object.freeze(definitions.map(d=>Object.freeze({...d,...(d.reward?{reward:Object.freeze(d.reward)}:{})})));
const known=new Set(PLATFORM_ACHIEVEMENTS.map(d=>d.id));
export function checkedPlatformAchievements(value){
 if(value===undefined)return [];
 if(!Array.isArray(value)||value.length>known.size||new Set(value).size!==value.length||value.some(id=>typeof id!=='string'||!known.has(id)))throw Error('Invalid platform achievement history');
 return [...value];
}
export function platformProgress(profile,pack=null,state=null){
 const earned=new Set(checkedPlatformAchievements(profile.platformAchievementIds));
 const closed=profile.solvedCaseIds?.length||0;
 if(closed>=1)earned.add('platform_first_closure');
 if(closed>=3)earned.add('platform_three_cases');
 if((profile.earnedEvidenceChallenges??[]).length)earned.add('platform_proof');
 // Award only from valid case-associated, normalized save observations. The
 // caller is responsible for using the game's persisted local save, not a report.
 if(pack&&state?.caseId===pack.id&&state.schema===1&&Array.isArray(pack.records)&&Array.isArray(state.opened)&&Array.isArray(state.retrieved)&&Array.isArray(state.pins)&&Array.isArray(state.threads)){
   const reviewed=reviewedSources(pack,state),ids=new Set(reviewed.map(r=>r.id));
   if(ids.size)earned.add('platform_first_lead');
   const hasNote=[state.notes,state.timelineNotes].some(v=>typeof v==='string'&&v.trim().length>=20);
   if(ids.size&&hasNote)earned.add('platform_field_notebook');
   if(safeBoardThreads(pack,state).some(t=>ids.has(t.a)&&ids.has(t.b)))earned.add('platform_connection');
   if(pack.records.length>0&&ids.size===pack.records.length)earned.add('platform_archive_complete');
 }
 return PLATFORM_ACHIEVEMENTS.filter(d=>earned.has(d.id)).map(d=>d.id);
}
export const platformRewards=p=>PLATFORM_ACHIEVEMENTS.filter(d=>d.reward&&(p.platformAchievementIds??[]).includes(d.id)).map(d=>d.reward);
export function platformAchievementView(p){const earned=new Set(checkedPlatformAchievements(p.platformAchievementIds));return PLATFORM_ACHIEVEMENTS.map(d=>d.secret&&!earned.has(d.id)?{id:'hidden',label:'Hidden achievement',description:'Discover through ordinary play.',earned:false,secret:true}:{...d,earned:earned.has(d.id)});}
