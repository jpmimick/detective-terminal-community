import {reviewInvestigatorBackup} from './backup-review.mjs';
import {assertEmptyMigrationTarget} from './offline-migration.mjs';
const MAX=5_000_000;
const size=raw=>typeof raw==='string'&&raw.length<=MAX&&new TextEncoder().encode(raw).length<=MAX&&raw.length>0;
export function createGuestTransfer(message,{guest=false,makeId=()=>crypto.randomUUID(),timeout=30000}={}){
 if(!message||typeof message.postMessage!=='function')throw Error('Guest transfer unavailable');
 let pending=null,closed=false;
 function finish(error,value){const p=pending;pending=null;if(!p)return;clearTimeout(p.timer);if(error)p.reject(error);else p.resolve(value)}
 const listener=e=>{if(message.onmessage!==listener){finish(Error('Guest transfer replaced'));return}try{if(typeof e.data!=='string'||e.data.length>30_100_000)return;const r=JSON.parse(e.data);if(!pending||r?.id!==pending.id)return;if(r.status==='ok'&&pending.kind==='read'&&size(r.raw))finish(null,r.raw);else if(r.status==='missing'&&pending.kind==='read')finish(null,null);else if(r.status==='ok'&&pending.kind!=='read')finish(null,true);else finish(Error('Guest transfer unavailable or a previous copy is pending. Original saves retained.'))}catch{/* Uncorrelated malformed messages cannot complete a request. */}};
 message.onmessage=listener;
 const send=(kind,raw)=>{if(closed||pending)throw Error('Finish the current guest transfer');if(message.onmessage!==listener)throw Error('Guest transfer replaced');if(guest?!(kind==='stage'||kind==='discard'):kind!=='read')throw Error('Guest transfer operation denied');if(kind==='stage'&&!size(raw))throw Error('Guest backup exceeds size limit');const id=makeId();return new Promise((resolve,reject)=>{pending={id,kind,resolve,reject,timer:setTimeout(()=>finish(Error('Guest transfer timed out; original saves retained')),timeout)};try{message.postMessage(JSON.stringify({id,kind,...(kind==='stage'?{raw}:{})}))}catch(e){finish(e)}})};
 return Object.freeze({stage:raw=>send('stage',raw),discard:()=>send('discard'),read:()=>send('read'),close(){closed=true;finish(Error('Guest transfer closed'));if(message.onmessage===listener)message.onmessage=null}});
}
/** Validate before downloads; only matching, signed free case versions are eligible. */
export async function prepareGuestCopy({raw,published,localRaw,cloudStatus,info,authorize,installed,install,preview}){
 if(!size(raw))throw Error('Invalid guest backup');
 assertEmptyMigrationTarget(localRaw);
 if(cloudStatus?.bytes!==0)throw Error('Cloud progress already exists; guest copy will not replace it');
 const free=new Map(published.filter(c=>c.access==='free').map(c=>[c.id,{id:c.id,version:c.version,sha256:c.sha256}]));
 reviewInvestigatorBackup(raw,[...free.keys()]);
 const b=JSON.parse(raw),required=new Set([...Object.entries(b.cases).filter(([,v])=>Object.keys(v).length).map(([id])=>id),...b.profile.solvedCaseIds]);
 const matching=id=>{const row=info(id),source=free.get(id);if(!source||row?.id!==id||row.access!=='free'||row.owned!==true||row.sha256!==source.sha256||row.version!==source.version)throw Error('Matching verified free investigation unavailable: '+id);return row};
 const checkAll=()=>{for(const id of required)matching(id)};
 for(const id of required){const row=matching(id);if(await authorize(row)!==true)throw Error('Matching verified free investigation unavailable: '+id);checkAll()}
 // No local progress changes before the existing, separately confirmed migration.
 for(const id of required){const present=await installed(id);checkAll();if(!present){await install(id);checkAll()}if(!await installed(id))throw Error('Matching investigation installation failed: '+id);checkAll()}
 checkAll();return preview(raw);
}
