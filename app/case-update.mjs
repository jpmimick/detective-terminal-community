/* Default update policy remains artwork-only. B47 allows exact, publisher-reviewed
 * editorial endpoints per bundled case, including B43 direct upgrades. Whole-semantic hashes pin both endpoints.
 * No save is read or written here. */
import {sha256Utf8} from './case-package.mjs';
const PERSON_ART=new Set(['portraitThumb','portraitFull','portraitAlt','portraitCaption']);
const RECORD_ART=new Set(['evidenceImage','evidenceAlt','evidenceCaption','evidenceKind']);
const strip=(value,fields)=>Object.fromEntries(Object.entries(value).filter(([key])=>!fields.has(key)));
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value;
export function investigationSemantics(entry){
 const {id,title,pack,truth,achievement}=entry;
 return JSON.stringify(canonical({id,title,pack:{...pack,people:pack.people.map(p=>strip(p,PERSON_ART)),records:pack.records.map(r=>strip(r,RECORD_ART))},truth,achievement}));
}
export function assertArtworkOnlyReplacement(old,next,version){
 if(!old)return;
 if(!Number.isSafeInteger(old.version)||old.version<1||old.version>version)throw Error('Cannot overwrite a newer or invalid installed case');
 if(investigationSemantics(old)!==investigationSemantics(next))throw Error('Case content changed; a compatible artwork-only update is required. Existing download was kept.');
}

const EDITORIAL_MIGRATIONS=Object.freeze({
  "qr-001": {
    "version": 6,
    "from": [
      "c0fef050ca77dde3fbdf5283260ed3a89595037cbe5c27f3ee45afd61cdb53af",
      "fd548d6c54107713812eed264b472f894eda90dde29344c06652ff0d718f6897"
    ],
    "to": "be3dff69135d5bab62139a4b25eb0560420cd9221234443ec8026232d6c12e65"
  },
  "bw-002": {
    "version": 6,
    "from": [
      "7ad6ae0bb39b09b80e632d05ee61a5267f5d6d8ce9f8d963c13edb8c114a59fe",
      "517dfa890f023f3233b708ff399c2e22bda640523622618892706c724722e3fc"
    ],
    "to": "d4aa4aa05ef6d8608dcf43b1f50f9b1bc6a2fb23725595aa90c19a888024eee0"
  },
  "as-003": {
    "version": 4,
    "from": [
      "86f7cef60c0c34cee3226ffe0541e5fe8803dbca41636a4ccec765adcb952055",
      "dcedbb8b58371bda4a21ca83d2c0a38947a6f86463fffeb69835c13b4c64e38c"
    ],
    "to": "17ea984383ea2d7c008ffa3dc759e14d9de4465480b4842932454773ca582163"
  }
});
export async function assertCompatibleCaseReplacement(old,next,version,cryptoProvider=globalThis.crypto){
 if(!old)return;
 if(!Number.isSafeInteger(old.version)||old.version<1||old.version>version)throw Error('Cannot overwrite a newer or invalid installed case');
 const from=investigationSemantics(old),to=investigationSemantics(next);
 if(from===to)return;
 const pin=Object.hasOwn(EDITORIAL_MIGRATIONS,next.id)?EDITORIAL_MIGRATIONS[next.id]:null;
 if(pin&&old.id===next.id&&version===pin.version&&old.version<version&&
    pin.from.includes(await sha256Utf8(from,cryptoProvider))&&await sha256Utf8(to,cryptoProvider)===pin.to)return;
 throw Error('Case content changed outside the approved update. Existing download was kept.');
}
