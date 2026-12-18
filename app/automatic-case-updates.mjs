/* Quiet updates for already-installed, unused cases. Signed current catalog
 * permission is required before fetch AND before commit. Never touch saves.
 * Artwork-only compatibility is intentionally stricter than manual updates. */
import {verifyCaseFile,validateCaseFile} from './case-package.mjs';
import {investigationSemantics} from './case-update.mjs';
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function hasStoredCaseProgress(storage,slot,id){
 try{
  const key=slot==='default'?`dt-alpha-${id}`:`dt-alpha-${slot}-${id}`;
  return [`dt-started-v1-${slot}-${id}`,key,`${key}:recovery.0`,`${key}:recovery.1`,`${key}:damaged`].some(k=>storage.getItem(k)!==null);
 }catch{return true}
}
export function createAutomaticCaseUpdates({library,canUpdate,clock=Date.now,intervalMs=300000,maxPerRun=2}){
 const attempts=new Map();let busy=false;
 const eligible=id=>{try{return canUpdate(id)===true}catch{return false}};
 return async function run(){
  if(busy)return [];busy=true;const results=[];
  try{
   if(!library.repository.compareAndSet||!library.retainSource)return results;
   let count=0;
   for(const card of [...library.catalog]){
    if(count>=maxPerRun)break;
    if(!eligible(card.id))continue;
    const pin=JSON.stringify(card);
    const stillListed=()=>library.catalog.some(c=>c.id===card.id&&JSON.stringify(c)===pin);
    const key='case:'+card.id;let old;
    try{old=await library.repository.get(key)}catch{results.push({id:card.id,status:'STORAGE_UNAVAILABLE'});continue}
    if(!old||!Number.isSafeInteger(old.version)||old.version<1||old.version>=card.version)continue;
    const attemptKey=card.id+':'+card.version+':'+card.sha256;
    const now=clock();if(attempts.has(attemptKey)&&now-attempts.get(attemptKey)<intervalMs)continue;
    attempts.set(attemptKey,now);count++;
    try{
     if(old.id!==card.id||typeof old.sourceRaw!=='string')throw Error('Unverified prior package');
     const prior=validateCaseFile(old.sourceRaw);
     if(!['id','title','pack','truth','media','achievement'].every(k=>same(old[k],prior[k])))throw Error('Prior package mismatch');
     if(!eligible(card.id)||!stillListed()||!await library.authorize(card)||!stillListed()||!eligible(card.id)){results.push({id:card.id,status:'DEFERRED'});continue}
     const input=await library.provider.fetch(card.fileRef),raw=typeof input==='string'?input:JSON.stringify(input),next=await verifyCaseFile(raw,card.sha256,library.cryptoProvider);
     if(next.id!==card.id||next.title!==card.title||!same(next.achievement,card.achievement))throw Error('Catalog mismatch');
     if(investigationSemantics(old)!==investigationSemantics(next)){results.push({id:card.id,status:'REVIEW_REQUIRED'});continue}
     if(!eligible(card.id)||!stillListed()||!await library.authorize(card)||!stillListed()||!eligible(card.id)){results.push({id:card.id,status:'DEFERRED'});continue}
     const guard=()=>eligible(card.id)&&stillListed();
     const saved={...next,version:card.version,installedAt:new Date(now).toISOString(),sourceRaw:raw};
     const changed=await library.repository.compareAndSet(key,old,saved,guard);
     results.push({id:card.id,status:changed?'UPDATED':'DEFERRED'});
    }catch{results.push({id:card.id,status:'UPDATE_UNAVAILABLE'})}
   }
   return results;
  }finally{busy=false}
 };
}
