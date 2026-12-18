// Copy an explicitly chosen old offline export into an empty, authenticated slot.
// Backup bytes grant no purchases or server awards; no old profile is deleted.
import {reviewInvestigatorBackup} from './backup-review.mjs';
import {verifyProfile,DEFAULT_TITLE_ID} from './profile-identity.mjs';
const idPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
export function assertEmptyMigrationTarget(raw){
 const b=JSON.parse(raw),p=verifyProfile(b.profile);
 if(Object.values(b.cases).some(v=>Object.keys(v).length)||p.solvedCaseIds.length||p.achievementBadgeIds.length||p.portraitDataUrl||p.displayName!=='Detective'||p.avatarId!=='silhouette'||p.equippedTitleId!==DEFAULT_TITLE_ID||b.displayPrefs!==null)throw Error('Local investigator already has progress or custom settings. Migration will not overwrite it.');
 // Any earned progress blocks migration to this slot.
 if(p.platformAchievementIds.length)throw Error('Local investigator already has achievements');
 return true;
}
export function prepareOfflineMigration(raw,id,ids,verifyCase){
 if(!idPattern.test(id)||typeof verifyCase!=='function')throw Error('Verified destination and case validation required');
 if(typeof raw!=='string'||new TextEncoder().encode(raw).length>5_000_000)throw Error('Invalid backup size');
 const b=JSON.parse(raw);const old=verifyProfile(b.profile);reviewInvestigatorBackup(raw,ids,[],verifyCase);for(const [caseId,items] of Object.entries(b.cases)){if(Object.keys(items).length&&!['primary',':recovery.0',':recovery.1'].some(k=>Object.hasOwn(items,k)))throw Error('Started or damaged-only investigation requires a readable backup before migration');}for(const caseId of old.solvedCaseIds){if(!b.cases[caseId]||!['primary',':recovery.0',':recovery.1'].some(k=>Object.hasOwn(b.cases[caseId],k)))throw Error('Completed case requires a readable case save before migration');}
 // Construct an allowlisted envelope; never carry arbitrary authorization data.
 const profile={};for(const k of ['schemaVersion','displayName','avatarId','portraitDataUrl','equippedTitleId','unlockedTitleIds','achievementBadgeIds','solvedCaseIds','showcasedBadgeIds','createdAt','updatedAt','platformAchievementIds','equippedBorderId','equippedThemeId','earnedCaseCosmetics','earnedEvidenceChallenges'])if(old[k]!==undefined)profile[k]=old[k];
 const next=JSON.stringify({format:'detective-terminal-investigator-backup',version:1,exportedAt:b.exportedAt,profile:verifyProfile({...profile,profileId:id,slotId:'default'}),displayPrefs:b.displayPrefs??null,cases:b.cases});
 return {raw:next,summary:reviewInvestigatorBackup(next,ids,[],verifyCase)};
}
