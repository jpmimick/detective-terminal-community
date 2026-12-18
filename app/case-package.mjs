/* B22 — Portable DATA-ONLY investigation file. Never evaluate user-supplied code.
 * Purchase entitlements are checked by the catalog service BEFORE fetch; hashes
 * detect corruption, but are NOT signatures nor proof of a valid purchase.
 */
import {validatePack} from './engine.mjs';
export const CASE_FORMAT='detective-terminal-case';
export const CASE_FORMAT_VERSION=2;
export const MAX_CASE_FILE_BYTES=25_000_000;
const CASE_ID=/^[a-z][a-z0-9-]{1,45}$/;
const ASSET_PATH=/^\.\/assets\/[a-z0-9/_-]+\.(?:webp|png|jpg|jpeg)$/i;
const SHA=/^[0-9a-f]{64}$/i;
const cleanString=s=>typeof s==='string'&&s.trim().length>0;
const AWARD_ID=/^[a-z][a-z0-9_:-]{2,79}$/;
const REWARD_TYPES=new Set(['title','badge','border','theme','avatar','emblem']);
/** Author-controlled cosmetic metadata only; never executable behavior or private truth. */
export function validateCaseAchievement(value,caseId){
 if(!value||typeof value!=='object'||Array.isArray(value)||!CASE_ID.test(caseId||''))throw Error('Case achievement missing');
 const {id,label,description,rewards}=value;
 if(!AWARD_ID.test(id||'')||id!==`case_complete_${caseId}`)throw Error('Achievement ID must be deterministic for the case');
 for(const [s,max] of [[label,90],[description,240]])if(typeof s!=='string'||!s.trim()||s.length>max||/[\x00-\x1f\x7f]/.test(s))throw Error('Invalid public achievement description');
 if(!Array.isArray(rewards)||rewards.length<1||rewards.length>5)throw Error('Every case must grant 1–5 collectible rewards');
 const ids=new Set();
 const safeRewards=rewards.map(r=>{
  if(!r||typeof r!=='object'||Array.isArray(r)||!AWARD_ID.test(r.id||'')||!REWARD_TYPES.has(r.type)||typeof r.label!=='string'||!r.label.trim()||r.label.length>70||/[\x00-\x1f\x7f]/.test(r.label))throw Error('Invalid case reward');
  if(ids.has(r.id))throw Error('Duplicate case reward ID');
  ids.add(r.id);
  return {id:r.id,type:r.type,label:r.label};
 });
 return {id,label,description,rewards:safeRewards};
}

const bytesText=x=>new TextEncoder().encode(x);
export function caseMediaRefs(pack){
 const all=[...(pack.people||[]).flatMap(p=>[p.portraitThumb,p.portraitFull]),...(pack.records||[]).map(r=>r.evidenceImage)];
 return [...new Set(all.filter(Boolean))].sort();
}
export function validateCaseFile(input){
 const raw=typeof input==='string'?input:JSON.stringify(input);
 if(typeof raw!=='string'||bytesText(raw).length>MAX_CASE_FILE_BYTES)throw Error('Case file missing or too large');
 let file;try{file=JSON.parse(raw)}catch(e){throw Error('Case file is not valid JSON')}
 if(!file||Array.isArray(file)||file.format!==CASE_FORMAT||file.formatVersion!==CASE_FORMAT_VERSION)throw Error('Unsupported case package format');
 if(!file.pack||!file.truth||!CASE_ID.test(file.pack.id||''))throw Error('Case package is missing its case data');
 const achievement=validateCaseAchievement(file.achievement,file.pack.id);
 for(const record of file.pack.records||[]){
  if(record.evidenceKind!==undefined&&(!['reconstruction','archive-photo'].includes(record.evidenceKind)||!record.evidenceImage||!cleanString(record.evidenceCaption)))throw Error('Invalid evidence image provenance');
 }
 const errors=validatePack(file.pack,file.truth);
 if(errors.length)throw Error('Invalid investigation: '+errors.slice(0,8).join('; '));
 if(!file.media||Array.isArray(file.media)||typeof file.media!=='object')throw Error('Missing media map');
 const expected=caseMediaRefs(file.pack);
 if(Object.keys(file.media).length!==expected.length)throw Error('Case artwork count does not match evidence');
 for(const mediaRef of expected){
  if(!ASSET_PATH.test(mediaRef))throw Error('Unsupported case artwork path');
  const media=file.media[mediaRef];
  if(!cleanString(media)||!/^data:image\/(?:webp|png|jpeg);base64,[a-z0-9+/]+={0,2}$/i.test(media))throw Error('Missing or invalid bundled artwork: '+mediaRef);
  if(media.length>14_000_000)throw Error('Artwork too large');
  const [header,encoded]=media.split(',');
  const extension=mediaRef.split('.').pop().toLowerCase();
  const expectedType=extension==='jpg'?'jpeg':extension;
  if(header!==`data:image/${expectedType};base64`)throw Error('Artwork type does not match extension');
  let bytes;try{bytes=atob(encoded)}catch(e){throw Error('Invalid artwork encoding')}
  const png=bytes.startsWith('\x89PNG\r\n\x1a\n');
  const webp=bytes.startsWith('RIFF')&&bytes.slice(8,12)==='WEBP';
  const jpg=bytes.charCodeAt(0)===255&&bytes.charCodeAt(1)===216&&bytes.charCodeAt(2)===255;
  if(!({webp, png, jpeg:jpg}[expectedType]))throw Error('Damaged or mismatched case artwork');
 }
 for(const key of Object.keys(file.media))if(!expected.includes(key))throw Error('Unreferenced artwork in case package');
 // Data URL images are for client display, never embedded as executable scripts.
 return {id:file.pack.id,title:file.pack.title,pack:file.pack,truth:file.truth,media:file.media,achievement};
}
export async function sha256Utf8(text,cryptoProvider=globalThis.crypto){
 if(!cryptoProvider?.subtle?.digest)throw Error('Cryptographic digest unavailable');
 const result=await cryptoProvider.subtle.digest('SHA-256',bytesText(text));
 return [...new Uint8Array(result)].map(n=>n.toString(16).padStart(2,'0')).join('');
}
export async function verifyCaseFile(input,expectedSha256,cryptoProvider=globalThis.crypto){
 if(!SHA.test(expectedSha256||''))throw Error('Case download missing verified catalog digest');
 const raw=typeof input==='string'?input:JSON.stringify(input);
 const actual=await sha256Utf8(raw,cryptoProvider);
 if(actual!==expectedSha256.toLowerCase())throw Error('Case package checksum mismatch');
 return validateCaseFile(raw);
}
export function publicCaseCard({id,title,description='',estimatedMinutes=20,sha256,fileRef,access='free',priceSku=null,version=1,achievement,collection='classic',tone='grounded'}){
 if(!CASE_ID.test(id||'')||!cleanString(title)||title.length>128||!Number.isSafeInteger(version)||version<1||!SHA.test(sha256||'')||!cleanString(fileRef))throw Error('Invalid case catalog entry');
 if(!['free','paid','private'].includes(access))throw Error('Invalid case access category');
 if(access==='paid'&&(!/^[a-z][a-z0-9_.]{1,90}$/.test(priceSku||'')))throw Error('Paid case missing product SKU');
 if(access!=='paid'&&priceSku!==null)throw Error('Unexpected price SKU');
 if(!['classic','seasonal'].includes(collection)||!['grounded','supernatural'].includes(tone))throw Error('Invalid case collection or tone');
 const safeAchievement=validateCaseAchievement(achievement,id);
 if(!Number.isInteger(estimatedMinutes)||estimatedMinutes<5||estimatedMinutes>300)throw Error('Invalid case duration');
 return {id,title,description:String(description).slice(0,350),estimatedMinutes,sha256:sha256.toLowerCase(),fileRef,access,priceSku,version,achievement:safeAchievement,collection,tone};
}
