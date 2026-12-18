/* B22 — Case library is a transport/storage layer, independent of the UI and engine.
 * 'provider' is replaceable (Drive in QA, dedicated cloud in production).
 * Important: this is not a payment processor and never trusts user-edited
 * localStorage claims as evidence of a purchase. Paid/private fetch must be
 * authorized by a real server before provider.fetch can be invoked.
 */
import {publicCaseCard,verifyCaseFile} from './case-package.mjs';
import {assertCompatibleCaseReplacement} from './case-update.mjs';
const SAFE_KEY=/^[a-z][a-z0-9-]{1,45}$/;
export class CaseLibrary{
 constructor({provider,repository,authorize=async entry=>entry.access==='free',cryptoProvider=globalThis.crypto,retainSource=false}){
  if(typeof provider?.list!=='function'||typeof provider?.fetch!=='function')throw Error('Missing case source adapter');
  if(typeof repository?.get!=='function'||typeof repository?.set!=='function')throw Error('Missing local case repository');
  this.provider=provider;this.repository=repository;this.authorize=authorize;this.cryptoProvider=cryptoProvider;this.retainSource=retainSource;
  this.catalog=[];this.refreshGeneration=0;
 }
 async refresh(){
  const generation=++this.refreshGeneration;
  const rows=await this.provider.list();
  if(generation!==this.refreshGeneration)throw Error('Case catalog refresh superseded');
  if(!Array.isArray(rows)||rows.length>500)throw Error('Invalid or oversized case library index');
  const parsed=rows.map(publicCaseCard);const ids=parsed.map(x=>x.id);
  if(new Set(ids).size!==ids.length)throw Error('Duplicate published case in connected folder');
  // Fetch only public metadata. Paid content is not downloaded here.
  this.catalog=parsed;const available=await this.available();
  if(generation!==this.refreshGeneration)throw Error('Case catalog refresh superseded');
  return available;
 }
 async available(){
  const rows=[];
  for(const x of this.catalog){
   const installed=await this.repository.get('case:'+x.id);
   rows.push({...x,installed:Boolean(installed?.pack?.id===x.id),updateAvailable:Boolean(installed&&installed.version<x.version)});
  }
  return rows;
 }
 async install(id){
  if(!SAFE_KEY.test(id||''))throw Error('Invalid case ID');
  const entry=this.catalog.find(item=>item.id===id);
  if(!entry)throw Error('Case is not in the connected library');
  // Pin the listing and previous storage state before asynchronous authorization or download.
  const catalogPin=JSON.stringify(entry);
  const stillListed=()=>{const current=this.catalog.find(item=>item.id===id);return !!current&&JSON.stringify(current)===catalogPin};
  const key='case:'+id;
  const old=await this.repository.get(key);
  if(!stillListed())throw Error('Case catalog changed; retry the download');
  const permitted=await this.authorize(entry);
  if(permitted!==true)throw Error('Case is locked; purchase or invitation not verified');
  if(!stillListed())throw Error('Case catalog changed; retry the download');
  // Only now download the actual case (including offline answer logic).
  const input=await this.provider.fetch(entry.fileRef);
  const raw=typeof input==='string'?input:JSON.stringify(input);
  const valid=await verifyCaseFile(raw,entry.sha256,this.cryptoProvider);
  if(valid.id!==entry.id||valid.title!==entry.title)throw Error('Downloaded case does not match its catalog listing');
  await assertCompatibleCaseReplacement(old,valid,entry.version,this.cryptoProvider);
  if(JSON.stringify(valid.achievement)!==JSON.stringify(entry.achievement))throw Error('Downloaded achievement does not match published reward preview');
  const saved={...valid,version:entry.version,installedAt:new Date().toISOString(),...(this.retainSource?{sourceRaw:raw}:{})};
  // Recheck the verified entitlement after the download and before publication.
  if(!stillListed()||await this.authorize(entry)!==true||!stillListed())throw Error('Case catalog or permission changed; retry the download');
  // The real IndexedDB repository supplies an atomic compare-and-set. Older
  // QA adapters lack this API; keep their compatibility without claiming atomicity.
  if(typeof this.repository.compareAndSet==='function'){
   if(!await this.repository.compareAndSet(key,old,saved,stillListed))throw Error('Case storage or catalog changed; retry the download');
  }else{
   if(JSON.stringify(await this.repository.get(key))!==JSON.stringify(old)||!stillListed())throw Error('Case storage or catalog changed; retry the download');
   await this.repository.set(key,saved);
  }
  return {id:entry.id,title:entry.title,version:entry.version};
 }
 /** Import a user-selected LOCAL package only if it matches a trusted free catalog
  * entry. Never infer a paid entitlement from a local file or cached ownership flag.
  */
 async importFree(id,raw){
  if(!SAFE_KEY.test(id||''))throw Error('Invalid case ID');
  const entry=this.catalog.find(row=>row.id===id);
  if(!entry||entry.access!=='free')throw Error('Only catalog-verified free cases can be imported directly');
  const catalogPin=JSON.stringify(entry);
  const stillListed=()=>this.catalog.some(c=>c.id===id&&JSON.stringify(c)===catalogPin);
  const sourceRaw=typeof raw==='string'?raw:JSON.stringify(raw);
  const key='case:'+id,old=await this.repository.get(key);
  if(!stillListed())throw Error('Case catalog changed; retry the import');
  const valid=await verifyCaseFile(sourceRaw,entry.sha256,this.cryptoProvider);
  if(valid.id!==entry.id||valid.title!==entry.title||JSON.stringify(valid.achievement)!==JSON.stringify(entry.achievement))throw Error('Imported case does not match the trusted catalog');
  await assertCompatibleCaseReplacement(old,valid,entry.version,this.cryptoProvider);
  const saved={...valid,version:entry.version,installedAt:new Date().toISOString(),...(this.retainSource?{sourceRaw}:{})};
  if(!stillListed())throw Error('Case catalog changed; retry the import');
  if(typeof this.repository.compareAndSet==='function'){
   if(!await this.repository.compareAndSet(key,old,saved,stillListed))throw Error('Case storage or catalog changed; retry the import');
  }else{
   if(JSON.stringify(await this.repository.get(key))!==JSON.stringify(old)||!stillListed())throw Error('Case storage or catalog changed; retry the import');
   await this.repository.set(key,saved);
  }
  return {id,title:valid.title,version:entry.version};
 }
 /** Only remove the package. Investigation save slots and achievements live
  * separately and are intentionally NOT deleted. */
 async remove(id){
  if(!SAFE_KEY.test(id||''))throw Error('Invalid case ID');
  if(typeof this.repository.delete!=='function')throw Error('Case repository cannot remove packages');
  const old=await this.repository.get('case:'+id);
  if(!old)return false;
  const key='case:'+id;
  if(typeof this.repository.compareAndDelete==='function'){
   if(!await this.repository.compareAndDelete(key,old,()=>true))throw Error('Case storage changed; retry removal');
  }else{
   if(JSON.stringify(await this.repository.get(key))!==JSON.stringify(old))throw Error('Case storage changed; retry removal');
   await this.repository.delete(key);
  }
  return true;
 }
 async getInstalled(id){
  if(!SAFE_KEY.test(id||''))throw Error('Invalid case ID');
  return (await this.repository.get('case:'+id))||null;
 }
}
export function inMemoryCaseRepository(){
 const store=new Map();return {get:async key=>store.get(key)||null,set:async(key,value)=>{store.set(key,value)},delete:async key=>{store.delete(key)},compareAndSet:async(key,expected,value,guard)=>{if(!guard()||JSON.stringify(store.get(key)??null)!==JSON.stringify(expected))return false;store.set(key,value);return true},compareAndDelete:async(key,expected,guard)=>{if(!guard()||JSON.stringify(store.get(key)??null)!==JSON.stringify(expected))return false;store.delete(key);return true},keys:async()=>[...store.keys()]};
}
/* A Drive adapter can use the OAuth-authorized folder's public metadata and a
 * provider-specific authenticated download. No permanent Google tokens here.
 * listFolder: async folderId => rows with appProperties containing PUBLIC info.
 * download: async fileId => raw case JSON. In production this callback MUST go
 * through an entitlement-aware service rather than exposing paid Drive links.
 */
export function createDriveFolderAdapter({folderId,listFolder,download}){
 if(!folderId||typeof listFolder!=='function'||typeof download!=='function')throw Error('Drive folder connection unavailable');
 return {
  async list(){
   const files=await listFolder(folderId);
   if(!Array.isArray(files))throw Error('Drive folder listing unavailable');
   return files.filter(f=>/^[-a-z0-9]+\.dtcase\.json$/i.test(f.name||'')).map(f=>{
    const p=f.appProperties||{};
    let achievement;try{achievement=JSON.parse(p.achievement||'null')}catch{throw Error('Invalid published achievement metadata')}
   return {id:p.caseId,title:p.title,description:p.description||'',estimatedMinutes:Number(p.estimatedMinutes||20),version:Number(p.version||1),access:p.access||'free',priceSku:p.priceSku||null,sha256:p.sha256,fileRef:f.id,achievement};
   });
  },
  fetch:ref=>download(ref)
 };
}
/* Durable offline case storage for browser/Android WebView. IndexedDB stores
 * packages separately from lightweight profile localStorage. Production
 * migrations/eviction/device-storage QA are still pending.
 */
export function indexedDBCaseRepository({indexedDBFactory=globalThis.indexedDB,databaseName='detective-terminal-cases-v1'}={}){
 if(!indexedDBFactory?.open)throw Error('IndexedDB unavailable; cannot install cases safely');
 const database=new Promise((resolve,reject)=>{
  const request=indexedDBFactory.open(databaseName,1);
  request.onupgradeneeded=()=>{const db=request.result;if(!db.objectStoreNames.contains('cases'))db.createObjectStore('cases')};
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error||Error('Offline case database unavailable'));
 });
 async function transact(mode,key,value){
  const db=await database;
  return new Promise((resolve,reject)=>{
   const transaction=db.transaction('cases',mode==='readonly'?'readonly':'readwrite');
   const request=mode==='readonly'?(key===undefined?transaction.objectStore('cases').getAllKeys():transaction.objectStore('cases').get(key)):mode==='delete'?transaction.objectStore('cases').delete(key):transaction.objectStore('cases').put(value,key);
   let result;
   request.onsuccess=()=>{result=request.result};
   request.onerror=()=>reject(request.error||Error('Case storage request failed'));
   transaction.oncomplete=()=>resolve(mode==='readonly'?result??null:undefined);
   transaction.onerror=()=>reject(transaction.error||Error('Case storage transaction failed'));
   transaction.onabort=()=>reject(transaction.error||Error('Case storage transaction aborted'));
  });
 }
 async function conditionalWrite(key,expected,value,guard,remove=false){
  const db=await database;
  return new Promise((resolve,reject)=>{
   const tx=db.transaction('cases','readwrite'),store=tx.objectStore('cases'),request=store.get(key);let changed=false;
   request.onsuccess=()=>{try{if(guard()&&JSON.stringify(request.result??null)===JSON.stringify(expected)){if(remove)store.delete(key);else store.put(value,key);changed=true}}catch(e){tx.abort()}};
   tx.oncomplete=()=>resolve(changed);tx.onerror=()=>reject(tx.error||Error('Case update transaction failed'));tx.onabort=()=>reject(tx.error||Error('Case update transaction aborted'));
  });
 }
 return {get:key=>transact('readonly',key),set:(key,value)=>transact('readwrite',key,value),compareAndSet:(key,expected,value,guard)=>conditionalWrite(key,expected,value,guard),compareAndDelete:(key,expected,guard)=>conditionalWrite(key,expected,null,guard,true),delete:key=>transact('delete',key),keys:()=>transact('readonly'),close:async()=>{(await database).close()}};
}
