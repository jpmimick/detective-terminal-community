/* B15: strictly read-only import preview. No stored profile or case may change
 * until the player explicitly confirms a subsequent validated restore.
 */
import {verifyProfile} from './profile-identity.mjs';
const SUFFIXES=['primary',':recovery.0',':recovery.1',':damaged'];
const MAX_BACKUP=5_000_000;
export function reviewInvestigatorBackup(raw,registeredIds,existingProfiles=[],verifyCase){
 if(typeof raw!=='string'||raw.length>MAX_BACKUP)throw Error('Select a readable investigator JSON backup under 5 MB.');
 let backup;try{backup=JSON.parse(raw)}catch{throw Error('This file is not valid JSON. Your saved investigators have not changed.')}
 if(!backup||backup.format!=='detective-terminal-investigator-backup'||backup.version!==1)throw Error('This is not a supported investigator backup. Choose an exported investigator backup, not a single-case save.');
 const profile=verifyProfile(backup.profile);
 if(!backup.cases||typeof backup.cases!=='object'||Array.isArray(backup.cases))throw Error('Investigator backup has invalid case data.');
 const supported=new Set(registeredIds);
 if(profile.solvedCaseIds.some(id=>!supported.has(id)))throw Error('A case completion in this backup is not supported by this installation.');
 if(backup.displayPrefs!=null){if(typeof backup.displayPrefs!=='string'||backup.displayPrefs.length>3000)throw Error('Invalid display preferences in backup.');try{JSON.parse(backup.displayPrefs)}catch{throw Error('Display preferences in backup are unreadable.')}}
 const cases=[];let salvagedCases=0,startedCases=0;
 for(const [caseId,items] of Object.entries(backup.cases)){
  if(!supported.has(caseId)||!items||typeof items!=='object'||Array.isArray(items))throw Error('Backup contains an unsupported investigation.');
  const keys=Object.keys(items);
  if(keys.some(k=>k!=='started'&&!SUFFIXES.includes(k)))throw Error('Backup has unknown case-save fields.');
  if(Object.hasOwn(items,'started')&&items.started!==true)throw Error('Invalid case-started marker.');
  const present=SUFFIXES.filter(s=>Object.hasOwn(items,s));
  for(const k of present)if(typeof items[k]!=='string'||items[k].length>1_500_000)throw Error('Invalid case snapshot.');
  const readable=SUFFIXES.slice(0,3).filter(k=>present.includes(k)&&(!verifyCase||safeVerify(verifyCase,caseId,items[k])));
  if(present.some(k=>k!==':damaged')&&!readable.length)throw Error('No readable recovery for one of the cases. The file was not imported.');
  if(present.includes('primary')&&!readable.includes('primary')){
   if(present.includes(':damaged')&&items[':damaged']!==items.primary)throw Error('Two distinct damaged copies require creator review before import.');
   salvagedCases++;
  }
  if(items.started===true)startedCases++;
  cases.push({id:caseId,hasSave:readable.length>0,hasRecovery:readable.some(k=>k!== 'primary')});
 }
 const existing=existingProfiles.find(p=>p.profileId===profile.profileId);
 const exported=new Date(backup.exportedAt);
 return Object.freeze({
  displayName:profile.displayName,
  avatarId:profile.avatarId,
  closedCases:profile.solvedCaseIds.length,
  caseCount:cases.filter(c=>c.hasSave).length,
  startedCases,
  salvagedCases,
  exportDate:Number.isNaN(exported.getTime())?'Unknown date':exported.toISOString().slice(0,10),
  action:existing?'replace':'import',
  matchingSlot:existing?.id||null,
  caseSummaries:cases
 });
}
function safeVerify(fn,id,raw){try{fn(id,raw);return true}catch{return false}}
