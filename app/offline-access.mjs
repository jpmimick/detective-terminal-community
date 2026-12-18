/* Prototype signed offline grants. The verification key is pinned by the caller,
 * never read from the cached grant. No session bearer is persisted here. */
import {publicCaseCard,MAX_CASE_FILE_BYTES,verifyCaseFile} from './case-package.mjs';
export const OFFLINE_WINDOW_MS=7*24*60*60*1000;
const KEY='dt-connected-offline-v1';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const decode=s=>{if(typeof s!=='string'||!s.length||!/^[A-Za-z0-9_-]+$/.test(s))throw Error('Invalid offline grant encoding');return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))};
export async function verifyOfflineGrant(grant,{publicKey,profileId,now=Date.now(),cryptoProvider=globalThis.crypto}){
 if(!grant||typeof grant.payload!=='string'||grant.payload.length>2_000_000||typeof grant.signature!=='string'||grant.signature.length!==86)throw Error('Invalid offline grant');
 const bytes=decode(grant.payload),sig=decode(grant.signature);
 if(!await cryptoProvider.subtle.verify('Ed25519',publicKey,sig,bytes))throw Error('Invalid offline grant signature');
 const value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
 if(value.kind!=='dt-offline-v1'||!uuid.test(value.profileId||'')||(profileId!==undefined&&value.profileId!==profileId)||!Number.isSafeInteger(value.issuedAt)||!Number.isSafeInteger(value.expiresAt)||!Number.isSafeInteger(now)||now<value.issuedAt||now>=value.expiresAt||value.expiresAt-value.issuedAt>OFFLINE_WINDOW_MS||!Array.isArray(value.rows)||value.rows.length>500)throw Error('Offline grant expired, invalid, or for another investigator');
 const seen=new Set();const rows=value.rows.map(r=>{const c=publicCaseCard(r);if(seen.has(c.id)||c.fileRef!==c.id||typeof r.owned!=='boolean'||(c.access==='private'&&!r.owned)||!Number.isSafeInteger(r.bytes)||r.bytes<1||r.bytes>MAX_CASE_FILE_BYTES)throw Error('Invalid offline catalog');seen.add(c.id);return {...c,bytes:r.bytes,owned:r.owned}});
 return {...value,rows};
}
function publishGrant(storage,raw){storage.setItem(KEY,raw);if(storage.getItem(KEY)!==raw)throw Error('Offline grant storage write not verified')}
export function clearOfflineGrant(storage){storage.removeItem(KEY);if(storage.getItem(KEY)!==null)throw Error('Could not clear offline grant storage')}
// Parsed identity is used solely for deletion, never authorization. Do not
// hide a failed removal of a matching grant from the sign-out caller.
export function forgetOfflineGrant(storage,profileId){const raw=storage.getItem(KEY);if(!raw)return;let value;try{const saved=JSON.parse(raw);value=JSON.parse(new TextDecoder().decode(decode(saved.grant.payload)))}catch{return}if(value?.profileId===profileId&&storage.getItem(KEY)===raw)clearOfflineGrant(storage)}
export async function cacheOfflineGrant(storage,grant,options){const prior=storage.getItem(KEY),now=options.now??Date.now(),pinned={payload:grant?.payload,signature:grant?.signature};const v=await verifyOfflineGrant(pinned,{...options,now});options.beforeWrite?.();if(storage.getItem(KEY)!==prior)throw Error('Offline grant changed; refresh access');publishGrant(storage,JSON.stringify({grant:pinned,lastSeen:now}));return v}
export async function readOfflineGrant(storage,options){const raw=storage.getItem(KEY);if(!raw)throw Error('Connect to verify your investigator first');const saved=JSON.parse(raw),now=options.now??Date.now();if(!Number.isSafeInteger(saved.lastSeen)||now<saved.lastSeen)throw Error('Device clock moved backwards; reconnect to verify access');const v=await verifyOfflineGrant(saved.grant,{...options,now});options.beforeWrite?.();if(storage.getItem(KEY)!==raw)throw Error('Offline grant changed; refresh access');publishGrant(storage,JSON.stringify({grant:saved.grant,lastSeen:now}));return v}
export async function validateCachedCase(data,card,cryptoProvider=globalThis.crypto){
 try{if(data.version!==card.version||typeof data.sourceRaw!=='string')return false;const v=await verifyCaseFile(data.sourceRaw,card.sha256,cryptoProvider);return v.id===card.id&&v.title===card.title&&['pack','truth','media','achievement'].every(k=>JSON.stringify(data[k])===JSON.stringify(v[k]));}catch{return false}
}
