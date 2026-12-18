/* Version-neutral local save recovery adapter.
 * Keeps legacy primary keys/readable JSON, with the two most recent previous
 * snapshots as backups. This is not cloud sync or a substitute for a native DB.
 */
const backupKey=(key,index)=>key+':recovery.'+index;
const damagedKey=key=>key+':damaged';
const rawRead=(storage,key)=>storage.getItem(key);

// Archive unreadable bytes before replacing them. Never overwrite a distinct
// earlier damaged snapshot or pretend a storage write succeeded.
function preserveDamaged(storage,key,raw){
  const slot=damagedKey(key), prior=rawRead(storage,slot);
  if(prior!==null&&prior!==raw)throw Error('A distinct damaged save is already preserved; export recovery data before replacing it');
  if(prior!==raw)storage.setItem(slot,raw);
  if(rawRead(storage,slot)!==raw)throw Error('Damaged save archive readback did not match');
}
function verifiedSet(storage,key,raw){storage.setItem(key,raw);if(rawRead(storage,key)!==raw)throw Error('Save readback did not match');}
export function writeCaseSnapshot(storage,key,raw,decode=null){
  if(typeof key!=='string'||!key||typeof raw!=='string'||!raw)throw Error('Invalid save snapshot');
  const previous=rawRead(storage,key);
  if(decode!==null&&typeof decode!=='function')throw Error('Invalid save decoder');
  if(decode)decode(raw);
  if(previous===raw)return false;
  let rotate=previous!==null;
  if(rotate&&decode){try{decode(previous)}catch{preserveDamaged(storage,key,previous);rotate=false}}
  // localStorage operations are atomic individually but a three-slot rotation is not.
  // If a quota/security failure interrupts rotation, best-effort restore every old slot.
  // The old primary is deliberately written LAST so interrupted saves remain readable.
  const keys=[backupKey(key,1),backupKey(key,0),key];
  const originals=new Map(keys.map(slot=>[slot,rawRead(storage,slot)]));
  const touched=[];
  try{
    if(rotate){
      const backup=originals.get(backupKey(key,0));
      let readable=backup!==null;
      if(readable&&decode){try{decode(backup)}catch{preserveDamaged(storage,key,backup);readable=false}}
      // A corrupt first backup must not displace a good second backup.
      if(readable&&backup!==previous){
        const older=originals.get(backupKey(key,1));
        if(older!==null&&decode){try{decode(older)}catch{preserveDamaged(storage,key,older)}}
        touched.push(backupKey(key,1));
        verifiedSet(storage,backupKey(key,1),backup);
      }
      touched.push(backupKey(key,0));
      verifiedSet(storage,backupKey(key,0),previous);
    }
    touched.push(key);
    verifiedSet(storage,key,raw);
  }catch(error){
    let failedRollback=false;
    for(const slot of touched.reverse()){
      try{
        const prior=originals.get(slot);
        if(prior===null)storage.removeItem(slot);else storage.setItem(slot,prior);
      }catch(_){failedRollback=true}
    }
    for(const slot of touched){try{if(rawRead(storage,slot)!==originals.get(slot))failedRollback=true}catch(_){failedRollback=true}}
    if(failedRollback)throw Error('Save interrupted; rollback was blocked by storage. Do not clear existing saves: '+error.message);
    throw error;
  }
  return true;
}

export function readCaseSnapshot(storage,key,decode){
  if(typeof decode!=='function')throw Error('A case-specific save decoder is required');
  let hadData=false,primaryRaw=null;
  const candidates=[[key,'primary'],[backupKey(key,0),'backup-1'],[backupKey(key,1),'backup-2']];
  for(const [slot,source] of candidates){
    const raw=rawRead(storage,slot);
    if(raw===null)continue;
    hadData=true;
    if(source==='primary')primaryRaw=raw;
    try{
      const value=decode(raw);
      if(source!=='primary'){
        // Preserve the damaged source separately, never delete previous backups.
        try{
          if(primaryRaw!==null)preserveDamaged(storage,key,primaryRaw);
          verifiedSet(storage,key,raw);
        }catch(e){/* in-memory recovery still works; do not replace unarchived damaged bytes */}
      }
      return {value,source};
    }catch(e){/* try the next known snapshot */}
  }
  if(hadData)throw Error('The current save and both recovery snapshots are unreadable. Existing files were preserved.');
  return {value:null,source:'new'};
}

// An explicitly confirmed reset publishes the new primary first. Failed
// storage operations attempt to restore every touched slot; not crash-atomic.
export function resetCaseSnapshots(storage,key,raw){
  if(typeof key!=='string'||!key||typeof raw!=='string'||!raw)throw Error('Invalid reset snapshot');
  const slots=[key,backupKey(key,0),backupKey(key,1),damagedKey(key)],originals=new Map(slots.map(k=>[k,rawRead(storage,k)])),touched=[];
  try{
    touched.push(key);verifiedSet(storage,key,raw);
    for(const slot of slots.slice(1)){touched.push(slot);storage.removeItem(slot);if(rawRead(storage,slot)!==null)throw Error('Reset removal readback did not match')}
  }catch(error){
    let failed=false;
    for(const slot of touched.reverse()){try{const old=originals.get(slot);if(rawRead(storage,slot)!==old){if(old===null)storage.removeItem(slot);else storage.setItem(slot,old)}if(rawRead(storage,slot)!==old)failed=true}catch{failed=true}}
    if(failed)throw Error('Reset interrupted; rollback was blocked by storage. Do not clear existing saves: '+error.message);
    throw error;
  }
}
export function clearCaseSnapshots(storage,key){
  for(const slot of [key,backupKey(key,0),backupKey(key,1),damagedKey(key)])storage.removeItem(slot);
}

/** Non-mutating recovery audit for logs/support screens. Never returns raw notes or evidence. */
export function inspectCaseRecovery(storage,key,decode){
 if(typeof decode!=='function')throw Error('A case-specific save decoder is required');
 return [key,backupKey(key,0),backupKey(key,1),damagedKey(key)].map((slot,index)=>{
  const raw=rawRead(storage,slot);
  if(raw===null)return {slot:index===0?'primary':index===1?'backup-1':index===2?'backup-2':'damaged',status:'missing',bytes:0};
  try{decode(raw);return {slot:index===0?'primary':index===1?'backup-1':index===2?'backup-2':'damaged',status:'valid',bytes:raw.length}}
  catch(_){return {slot:index===0?'primary':index===1?'backup-1':index===2?'backup-2':'damaged',status:'invalid',bytes:raw.length}}
 });
}
