import {checkedPlatformAchievements,platformProgress} from './platform-progress.mjs';
import {checkedCosmetic} from './cosmetic-style.mjs';
import {validateCaseAchievement} from './case-package.mjs';
/* Investigator identity (B07). Public card data is intentionally separate from private storage identity.
 * No network calls, remote accounts, reward spoofing or export of other profiles.
 * Legacy slot IDs remain in place so B06 case progress keeps working.
 */
export const PROFILE_META_PREFIX = 'dt-profile-meta-v1-';
export const PROFILE_LIST_KEY = 'dt-profiles-v1';
export const DEFAULT_TITLE_ID = 'title_detective';
export const TITLES = Object.freeze([
 {id:DEFAULT_TITLE_ID,label:'Detective',minClosed:0},
 {id:'title_case_closer',label:'Case Closer',minClosed:1},
 {id:'title_senior_investigator',label:'Senior Investigator',minClosed:2},
 {id:'title_master_investigator',label:'Master Investigator',minClosed:8}
]);
export const earnedTitlesFor = solved => TITLES.filter(t=>solved>=t.minClosed);
export const titleName = id => TITLES.find(t=>t.id===id)?.label || 'Detective';
export const PHOTO_MAX_LENGTH = 190000;
const PHOTO_RE = /^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/;
export function validPortraitURI(value){return typeof value==='string'&&value.length<=PHOTO_MAX_LENGTH&&PHOTO_RE.test(value)};

export const AVATARS = Object.freeze([
  {id:'silhouette',label:'Classic investigator'},
  {id:'field',label:'Field investigator'},
  {id:'archive',label:'Archive investigator'},
  {id:'analyst',label:'Forensic analyst'}
]);
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SLOT=/^(?:default|p-[a-z0-9-]{2,80})$/;
const otherKeys=new Set(['__proto__','constructor','prototype']);
const CASE_ID=/^[a-z][a-z0-9-]{1,45}$/;
export const badgeIdForCase=id=>{if(!CASE_ID.test(id)||otherKeys.has(id))throw Error('Invalid case award identifier');return `badge_closed_${id}`};
const uniqueStrings=items=>Array.isArray(items)&&items.every(x=>typeof x==='string')&&new Set(items).size===items.length;

const cleanName=(name)=>{const str=String(name??'').trim();if(!str||str.length>64||/[\x00-\x1f\x7f]/.test(str))throw Error('Display name must be 1–64 readable characters');return str};
const validateAvatar=(id,portrait)=>id==='portrait'&&validPortraitURI(portrait)?id:AVATARS.some(x=>x.id===id)?id:'silhouette';
function randomId(cryptoProvider=globalThis.crypto){
 if(typeof cryptoProvider?.randomUUID==='function')return cryptoProvider.randomUUID();
 if(typeof cryptoProvider?.getRandomValues!=='function')throw Error('Secure device randomness unavailable; cannot create an investigator ID');
 const bytes=new Uint8Array(16);cryptoProvider.getRandomValues(bytes);bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
 const hex=[...bytes].map(x=>x.toString(16).padStart(2,'0')).join('');
 return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}
export function verifyProfile(profile){
 if(!profile||profile.schemaVersion!==1||!UUID.test(profile.profileId)||!SLOT.test(profile.slotId))throw Error('Invalid investigator identity');
 const name=cleanName(profile.displayName);
 if(profile.portraitDataUrl!==undefined&&!validPortraitURI(profile.portraitDataUrl))throw Error('Invalid personal portrait data');
 if(!AVATARS.some(x=>x.id===profile.avatarId)&&!(profile.avatarId==='portrait'&&validPortraitURI(profile.portraitDataUrl)))throw Error('Unknown investigator avatar');
 if(!Array.isArray(profile.unlockedTitleIds)||!uniqueStrings(profile.unlockedTitleIds)||!profile.unlockedTitleIds.includes(DEFAULT_TITLE_ID))throw Error('Invalid investigator title history');
 if(profile.unlockedTitleIds.some(id=>!TITLES.some(t=>t.id===id&&profile.solvedCaseIds?.length>=t.minClosed)))throw Error('Unrecognized/unearned investigator title');
 if(!TITLES.some(t=>t.id===profile.equippedTitleId&&profile.solvedCaseIds?.length>=t.minClosed)||!profile.unlockedTitleIds.includes(profile.equippedTitleId))throw Error('Unrecognized/unearned investigator title');
 if(!Array.isArray(profile.achievementBadgeIds)||!Array.isArray(profile.solvedCaseIds))throw Error('Invalid investigator achievements');
 if(!uniqueStrings(profile.achievementBadgeIds)||!uniqueStrings(profile.solvedCaseIds)||profile.solvedCaseIds.length>300)throw Error('Invalid/duplicate investigator achievements');
 if(profile.solvedCaseIds.some(id=>!CASE_ID.test(id)||otherKeys.has(id)))throw Error('Invalid solved case identifier');
 // Optional, backwards-compatible per-case rewards kept in the investigator's
 // existing exported profile metadata, separate from purchased case access.
 const caseCosmetics=profile.earnedCaseCosmetics??[];
 if(!Array.isArray(caseCosmetics)||caseCosmetics.length>300)throw Error('Invalid earned case reward collection');
 const awardCases=new Set(),awardIds=new Set(),rewardIds=new Set();
 for(const grant of caseCosmetics){
  if(!grant||typeof grant!=='object'||!profile.solvedCaseIds.includes(grant.caseId)||awardCases.has(grant.caseId))throw Error('Cosmetic awards require unique closed cases');
  awardCases.add(grant.caseId);
  const achievement=validateCaseAchievement(grant.achievement,grant.caseId);
  if(awardIds.has(achievement.id))throw Error('Duplicate case achievement');
  awardIds.add(achievement.id);
  for(const reward of achievement.rewards){if(rewardIds.has(reward.id))throw Error('Duplicate cosmetic reward');rewardIds.add(reward.id)}
 }
 // Optional evidence-challenge achievements stay on the investigator profile,
 // independently from downloaded case bytes, without touching legacy/recipient awards.
 const evidenceAwards=profile.earnedEvidenceChallenges??[];
 if(!uniqueStrings(evidenceAwards)||evidenceAwards.length>300||evidenceAwards.some(id=>!CASE_ID.test(id)||!profile.solvedCaseIds.includes(id)))
  throw Error('Evidence challenge achievements require unique completed cases');
 const selected=profile.showcasedBadgeIds===undefined?[]:profile.showcasedBadgeIds;
 if(!uniqueStrings(selected)||selected.length>3||selected.some(id=>!profile.achievementBadgeIds.includes(id)))throw Error('Showcase may contain only 0–3 earned badge pins');
 const expected=profile.solvedCaseIds.map(badgeIdForCase).sort();
 if(expected.length!==profile.achievementBadgeIds.length||expected.some((id,i)=>id!==[...profile.achievementBadgeIds].sort()[i]))throw Error('Investigator badges do not match closed cases');

 const platformAchievementIds=checkedPlatformAchievements(profile.platformAchievementIds);
 return {...profile,displayName:name,showcasedBadgeIds:selected,platformAchievementIds,equippedBorderId:checkedCosmetic(profile,'border',profile.equippedBorderId),equippedThemeId:checkedCosmetic(profile,'theme',profile.equippedThemeId)};
}
function fresh(slotId,displayName,cryptoProvider){
 const profileId=randomId(cryptoProvider);
 const time=new Date().toISOString();
 return verifyProfile({schemaVersion:1,profileId,slotId,displayName:cleanName(displayName),avatarId:'silhouette',equippedTitleId:DEFAULT_TITLE_ID,unlockedTitleIds:[DEFAULT_TITLE_ID],achievementBadgeIds:[],solvedCaseIds:[],showcasedBadgeIds:[],createdAt:time,updatedAt:time});
}
export function ensureProfile(storage,slotId,legacyName='Detective',cryptoProvider=globalThis.crypto){
 if(!SLOT.test(slotId))throw Error('Invalid investigator save slot');
 const k=PROFILE_META_PREFIX+slotId;
 const saved=storage.getItem(k);
 if(saved!==null){try{const profile=verifyProfile(JSON.parse(saved));if(profile.slotId!==slotId)throw Error('Mismatched save slot');return profile;}catch(e){throw Error('Investigator profile data is unreadable; original data preserved: '+e.message)}}
 const p=fresh(slotId,legacyName,cryptoProvider);storage.setItem(k,JSON.stringify(p));return p;
}
export function createProfile(storage,displayName,cryptoProvider=globalThis.crypto){
 const rows=readLegacyRows(storage);const id='p-'+randomId(cryptoProvider);
 const profile=fresh(id,displayName,cryptoProvider);
 storage.setItem(PROFILE_META_PREFIX+id,JSON.stringify(profile));
 rows.push({id,name:profile.displayName});storage.setItem(PROFILE_LIST_KEY,JSON.stringify(rows));
 return profile;
}
export function readLegacyRows(storage){
 let rows=[];try{const value=JSON.parse(storage.getItem(PROFILE_LIST_KEY)||'[]');if(Array.isArray(value))rows=value.filter(p=>p&&typeof p.id==='string'&&/^p-[a-z0-9-]{2,80}$/.test(p.id)&&typeof p.name==='string'&&p.name.trim()&&p.name.length<=64)}catch(e){/* legacy corruption kept intact */}
 return rows.filter((p,i,a)=>a.findIndex(x=>x.id===p.id)===i);
}
export function listProfiles(storage,cryptoProvider=globalThis.crypto){
 return [{id:'default',name:'Detective'},...readLegacyRows(storage)].map(p=>{
  const v=ensureProfile(storage,p.id,p.name,cryptoProvider);return {id:p.id,name:v.displayName,profileId:v.profileId,avatarId:v.avatarId,equippedTitleId:v.equippedTitleId,unlockedTitleIds:v.unlockedTitleIds,solvedCaseIds:v.solvedCaseIds,achievementBadgeIds:v.achievementBadgeIds,showcasedBadgeIds:v.showcasedBadgeIds};
 });
}
export function updateProfile(storage,slotId,changes,cryptoProvider=globalThis.crypto){
 const prior=ensureProfile(storage,slotId,'Detective',cryptoProvider);
 const allowed=Object.keys(changes).every(k=>['displayName','avatarId','portraitDataUrl'].includes(k));
 if(!allowed)throw Error('Only name, avatar and local portrait are editable');
 const portrait=changes.portraitDataUrl===undefined?prior.portraitDataUrl:changes.portraitDataUrl;
 if(portrait!==undefined&&portrait!==null&&!validPortraitURI(portrait))throw Error('Portrait must be a small locally processed WebP image');
 const photo=portrait||undefined;
 const avatar=changes.avatarId===undefined?prior.avatarId:changes.avatarId;
 if(avatar==='portrait'&&!validPortraitURI(photo))throw Error('Selected portrait avatar requires a valid saved photo');
 const next={...prior,displayName:changes.displayName===undefined?prior.displayName:cleanName(changes.displayName),avatarId:validateAvatar(avatar,photo),updatedAt:new Date().toISOString()};
 if(photo)next.portraitDataUrl=photo;else delete next.portraitDataUrl;
 const checked=verifyProfile(next);storage.setItem(PROFILE_META_PREFIX+slotId,JSON.stringify(checked));
 if(slotId!=='default'){
  const rows=readLegacyRows(storage).map(p=>p.id===slotId?{...p,name:checked.displayName}:p);
  storage.setItem(PROFILE_LIST_KEY,JSON.stringify(rows));
 }
 return checked;
}
export function equipTitle(storage,slotId,titleId,cryptoProvider=globalThis.crypto){
 const prior=ensureProfile(storage,slotId,'Detective',cryptoProvider);
 if(!TITLES.some(t=>t.id===titleId&&prior.solvedCaseIds.length>=t.minClosed))throw Error('That investigator title has not been earned');
 const unlocked=earnedTitlesFor(prior.solvedCaseIds.length).map(t=>t.id);
 const next=verifyProfile({...prior,equippedTitleId:titleId,unlockedTitleIds:unlocked,updatedAt:new Date().toISOString()});
 storage.setItem(PROFILE_META_PREFIX+slotId,JSON.stringify(next));return next;
}
/** Select up to three previously earned case pins for the optional shareable ID card.
 * Pin choices are cosmetic only and never affect earned awards or case progress.
 */
export function setShowcasedBadges(storage,slotId,badgeIds,cryptoProvider=globalThis.crypto){
 const previous=ensureProfile(storage,slotId,'Detective',cryptoProvider);
 if(!Array.isArray(badgeIds))throw Error('Badge pins must be an array');
 const next=verifyProfile({...previous,showcasedBadgeIds:badgeIds,updatedAt:new Date().toISOString()});
 storage.setItem(PROFILE_META_PREFIX+slotId,JSON.stringify(next));return next;
}
/** Cosmetics are earned independently from purchases, per investigator. */
export function equipCosmetic(storage,slotId,type,id,cryptoProvider=globalThis.crypto){
 const prior=ensureProfile(storage,slotId,'Detective',cryptoProvider);
 const value=checkedCosmetic(prior,type,id);
 const field=type==='border'?'equippedBorderId':'equippedThemeId';
 const next=verifyProfile({...prior,[field]:value,updatedAt:new Date().toISOString()});
 storage.setItem(PROFILE_META_PREFIX+slotId,JSON.stringify(next));return next;
}
// Merge derived achievements after a successful case save or verified closure.
// Never revoke an earned award merely because a case is removed or replayed.
export function recordPlatformProgress(storage,slotId,pack=null,state=null,cryptoProvider=globalThis.crypto){
 const prior=ensureProfile(storage,slotId,'Detective',cryptoProvider);
 const platformAchievementIds=platformProgress(prior,pack,state);
 const newlyEarned=platformAchievementIds.filter(id=>!prior.platformAchievementIds.includes(id));
 if(!newlyEarned.length)return {profile:prior,newlyEarned};
 const next=verifyProfile({...prior,platformAchievementIds,updatedAt:new Date().toISOString()});
 storage.setItem(PROFILE_META_PREFIX+slotId,JSON.stringify(next));return {profile:next,newlyEarned};
}
function withPlatformProgress(p,pack,state){return {...p,platformAchievementIds:platformProgress(p,pack,state)}}
const caseSlot=(slot,id)=>slot==='default'?`dt-alpha-${id}`:`dt-alpha-${slot}-${id}`;
const snapshots=['',':recovery.0',':recovery.1',':damaged'];
export function exportInvestigator(storage,slotId,caseIds,cryptoProvider=globalThis.crypto){
 const p=ensureProfile(storage,slotId,'Detective',cryptoProvider);
 const cases={};for(const id of caseIds){if(!/^[a-z][a-z0-9-]{1,45}$/.test(id)||otherKeys.has(id))throw Error('Invalid case ID');const slots={};const prefix=caseSlot(slotId,id);for(const suffix of snapshots){const raw=storage.getItem(prefix+suffix);if(raw!==null)slots[suffix||'primary']=raw}const started=storage.getItem(`dt-started-v1-${slotId}-${id}`);if(started==='1')slots.started=true;cases[id]=slots}
 return JSON.stringify({format:'detective-terminal-investigator-backup',version:1,exportedAt:new Date().toISOString(),profile:p,displayPrefs:storage.getItem('dt-display-v1-'+slotId),cases},null,2);
}
export function restoreInvestigator(storage,raw,caseIds,{replace=false,verifyCase}={}){
 if(typeof raw!=='string'||raw.length>5_000_000)throw Error('Investigator backup must be a readable JSON file under 5 MB');
 const data=JSON.parse(raw);if(data.format!=='detective-terminal-investigator-backup'||data.version!==1)throw Error('This is not a supported investigator backup');
 const p=verifyProfile(data.profile);if(!data.cases||typeof data.cases!=='object'||Array.isArray(data.cases))throw Error('Invalid case backup data');
 const allowed=new Set(caseIds);const writes=[],normalizedCases=new Map();
 if(p.solvedCaseIds.some(id=>!allowed.has(id)))throw Error('Investigator backup contains an unregistered achievement case');
 // Offline backup records are locally editable, not independently authoritative proof.
 // Issuance is tied to an accepted in-game verdict; server verification is a later commercial feature.

 // An attempted import must not itself create the default profile or rewrite storage.
 // Profile discovery here is deliberately read-only, unlike normal UI listProfiles().
 const present=[{id:'default'},...readLegacyRows(storage)].flatMap(row=>{
  const raw=storage.getItem(PROFILE_META_PREFIX+row.id);
  if(raw===null)return [];
  const existing=verifyProfile(JSON.parse(raw));
  if(existing.slotId!==row.id)throw Error('Stored profile slot is mismatched');
  return [{id:row.id,profileId:existing.profileId}];
 });
 const match=present.find(x=>x.profileId===p.profileId);
 if(match&&!replace)throw Error('This investigator already exists. Choose Replace only after making a separate backup.');
 let slot=match?.id||p.slotId;
 if(!match&&(slot==='default'||present.some(x=>x.id===slot)))slot='p-'+p.profileId;
 if(!SLOT.test(slot))throw Error('Invalid imported slot');
 const imported={...p,slotId:slot};
 for(const [id,items] of Object.entries(data.cases)){
  if(!allowed.has(id)||otherKeys.has(id)||!items||typeof items!=='object'||Array.isArray(items))throw Error('Backup contains an unknown case');
  // Validate and normalize all snapshots before mutating the destination. Older
  // corrupted snapshots are legitimate backup evidence; a readable recovery can
  // rescue an invalid current save. Keep the damaged original where possible.
  const normalized={...items};
  const snapshotKeys=['primary',':recovery.0',':recovery.1'];
  if(typeof verifyCase==='function'){
   const checks=new Map();
   for(const suffix of snapshotKeys){
    if(!Object.hasOwn(items,suffix))continue;
    if(typeof items[suffix]!=='string'||items[suffix].length>1_500_000)throw Error('Invalid case snapshot');
    try{verifyCase(id,items[suffix]);checks.set(suffix,true)}catch(_){checks.set(suffix,false)}
   }
   const readable=snapshotKeys.find(suffix=>checks.get(suffix)===true);
   if(checks.size&&!readable)throw Error('All snapshots for '+id+' are unreadable; backup not imported');
   if(checks.get('primary')===false){
    if(Object.hasOwn(normalized,':damaged')&&normalized[':damaged']!==normalized.primary)
     throw Error('Backup for '+id+' contains two distinct damaged snapshots; preserve the original and repair separately');
    normalized[':damaged']=normalized.primary;
    normalized.primary=normalized[readable];
   }
  }
  normalizedCases.set(id,normalized);
  for(const [suffix,value] of Object.entries(normalized)){
    if(suffix==='started'){if(value!==true)throw Error('Invalid started marker');writes.push([`dt-started-v1-${slot}-${id}`,'1']);continue}
    if(!['primary',':recovery.0',':recovery.1',':damaged'].includes(suffix)||typeof value!=='string'||value.length>1_500_000)throw Error('Invalid case snapshot');
    writes.push([caseSlot(slot,id)+(suffix==='primary'?'':suffix),value]);
  }
 }
 if(data.displayPrefs!==null&&data.displayPrefs!==undefined){if(typeof data.displayPrefs!=='string'||data.displayPrefs.length>3000)throw Error('Invalid display preferences');JSON.parse(data.displayPrefs);writes.push(['dt-display-v1-'+slot,data.displayPrefs])}
 if(match&&replace){
  // A full snapshot replaces the selected investigator's older case state;
  // missing slots are removed only after their originals are saved in the rollback guard.
  for(const id of caseIds){
   const imported=normalizedCases.get(id)||{};
   for(const suffix of ['primary',':recovery.0',':recovery.1',':damaged']){
    if(Object.hasOwn(imported,suffix))continue;
    writes.push([caseSlot(slot,id)+(suffix==='primary'?'':suffix),null]);
   }
   if(imported.started!==true)writes.push([`dt-started-v1-${slot}-${id}`,null]);
  }
 }
 const rows=readLegacyRows(storage);if(slot!=='default' &&!rows.some(x=>x.id===slot))rows.push({id:slot,name:imported.displayName});else if(slot!=='default')for(const x of rows)if(x.id===slot)x.name=imported.displayName;
 writes.push([PROFILE_META_PREFIX+slot,JSON.stringify(imported)]);
 writes.push([PROFILE_LIST_KEY,JSON.stringify(rows)]);
 // Validate before a single mutation; preserve every target's prior value on failure.
 const previous=new Map(writes.map(([key])=>[key,storage.getItem(key)]));
 const guard=match&&replace?'dt-profile-pre-restore-'+p.profileId:null;
 if(guard){
  const preimage=Object.fromEntries(previous);
  writes.unshift([guard,JSON.stringify({savedAt:new Date().toISOString(),preimage})]);
  previous.set(guard,storage.getItem(guard));
 }
 const verifiedWrite=(key,value)=>{
  if(value===null)storage.removeItem(key);else storage.setItem(key,value);
  if(storage.getItem(key)!==value)throw Error('Restore storage readback failed');
 };
 const touched=[];
 try{
  for(const [key,value] of writes){touched.push(key);verifiedWrite(key,value)}
 }catch(e){
  let failed=false;
  const rollback=key=>{try{const old=previous.get(key);if(storage.getItem(key)!==old)verifiedWrite(key,old);if(storage.getItem(key)!==old)failed=true}catch{failed=true}};
  for(const key of [...new Set(touched)].reverse())if(key!==guard)rollback(key);
  // Keep the verified preimage when restoring the original data fails.
  // Removing the guard then would discard the remaining recovery route.
  if(!failed&&guard&&touched.includes(guard))rollback(guard);
  if(failed)throw Error('Restore interrupted; rollback blocked by storage. Preserve existing recovery data: '+e.message);
  throw Error('Restore interrupted; original data recovered: '+e.message);
 }
 return {slotId:slot,profileId:imported.profileId,replaced:Boolean(match)};
}

/** Issue an achievement from a confirmed correct in-game reconstruction.
 * Once earned, awards survive case reset/replay. Local storage is not tamper-resistant.
 * Evidence citations are optional for case completion. The provided function
 * must be the game engine's authoritative verdict evaluator.
 */
export function grantAcceptedCase(storage,slotId,pack,truth,state,verifyVerdict,cryptoProvider=globalThis.crypto,caseAchievement=null){
 if(typeof verifyVerdict!=='function')throw Error('A verdict evaluator is required to award cases');
 if(!state?.solved||state.caseId!==pack?.id)throw Error('A completed case is required to issue an achievement');
 const verdict=verifyVerdict(pack,state,truth);
 if(!verdict?.solved)throw Error('Case closure is not backed by a valid reconstruction');
 const prior=ensureProfile(storage,slotId,'Detective',cryptoProvider);
 const solved=prior.solvedCaseIds.includes(pack.id);
 const oldCosmetics=prior.earnedCaseCosmetics??[];
 const hasCaseCosmetic=oldCosmetics.some(g=>g.caseId===pack.id);
 const achievement=caseAchievement===null?null:validateCaseAchievement(caseAchievement,pack.id);
 if(solved&&(!achievement||hasCaseCosmetic))return {profile:recordPlatformProgress(storage,slotId,pack,state,cryptoProvider).profile,awarded:false,cosmeticAwarded:false};
 const earnedCaseCosmetics=achievement&&!hasCaseCosmetic?[...oldCosmetics,{caseId:pack.id,achievement}]:oldCosmetics;
 const solvedCaseIds=solved?prior.solvedCaseIds:[...prior.solvedCaseIds,pack.id];
 const next=verifyProfile(withPlatformProgress({...prior,
  solvedCaseIds,
  achievementBadgeIds:solved?prior.achievementBadgeIds:[...prior.achievementBadgeIds,badgeIdForCase(pack.id)],
  unlockedTitleIds:earnedTitlesFor(solvedCaseIds.length).map(t=>t.id),
  earnedCaseCosmetics,
  updatedAt:new Date().toISOString()},pack,state));
 storage.setItem(PROFILE_META_PREFIX+slotId,JSON.stringify(next));
 return {profile:next,awarded:!solved,cosmeticAwarded:Boolean(achievement&&!hasCaseCosmetic)};
}

/** Grant an optional per-case supporting-evidence achievement, once per profile.
 * A separate, authoritative evidence check must pass AFTER a correct solution;
 * this must not lock ordinary case closure or share rewards between profiles.
 */
export function grantEvidenceChallenge(storage,slotId,pack,truth,state,verifyEvidence,cryptoProvider=globalThis.crypto){
 if(typeof verifyEvidence!=='function')throw Error('Evidence verifier required');
 if(!state?.solved||state.caseId!==pack?.id)throw Error('Complete the case before claiming evidence mastery');
 if(!verifyEvidence(pack,state,truth))throw Error('Supporting evidence challenge not met');
 const prior=ensureProfile(storage,slotId,'Detective',cryptoProvider);
 if(!prior.solvedCaseIds.includes(pack.id))throw Error('Case completion achievement required before evidence challenge');
 if((prior.earnedEvidenceChallenges??[]).includes(pack.id))return {profile:recordPlatformProgress(storage,slotId,pack,state,cryptoProvider).profile,awarded:false};
 const next=verifyProfile(withPlatformProgress({...prior,earnedEvidenceChallenges:[...(prior.earnedEvidenceChallenges??[]),pack.id],updatedAt:new Date().toISOString()},pack,state));
 storage.setItem(PROFILE_META_PREFIX+slotId,JSON.stringify(next));
 return {profile:next,awarded:true};
}
