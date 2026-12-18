/* B26 — async case-library presentation boundary, independent of the DOM.
 * No installed case is a supported boot state. All case payloads are data-only,
 * validated by CaseLibrary before IndexedDB commit. Case saves/awards are NOT here.
 */
import {CaseLibrary} from './case-library.mjs';
import {validatePack} from './engine.mjs';
export class InstalledCaseWorkspace {
 constructor({provider,repository,cryptoProvider,authorize,retainSource=false,validateInstalled}){
  this.authorize=authorize;this.validateInstalled=validateInstalled;this.library=new CaseLibrary({provider,repository,cryptoProvider,authorize,retainSource});
  this.installed=new Map();this.cards=[];this.viewGeneration=0;
 }
 async boot(){const generation=++this.viewGeneration;try{await this.library.refresh();if(generation!==this.viewGeneration)throw Error('Case view superseded');return await this.reloadFor(generation)}catch(e){if(generation===this.viewGeneration){this.installed.clear();this.cards=[];this.library.catalog=[]}throw e}}
 async reload(){return this.reloadFor(++this.viewGeneration)}
 async reloadFor(generation){
  const cards=await this.library.available();const valid=new Map();
  for(const card of cards){
   if(!card.installed||(this.authorize&&await this.authorize(card)!==true))continue;
   const data=await this.library.getInstalled(card.id);
   if(!data||(this.validateInstalled&&await this.validateInstalled(data,card)!==true)||data.id!==card.id||data.title!==card.title||data.version>card.version||
       JSON.stringify(data.achievement)!==JSON.stringify(card.achievement)||
       validatePack(data.pack,data.truth).length)continue;
   valid.set(card.id,{pack:data.pack,truth:data.truth,media:data.media,achievement:data.achievement});
  }
  if(generation!==this.viewGeneration)throw Error('Case view superseded');
  this.cards=cards.map(c=>({...c,installed:valid.has(c.id)}));this.installed=valid;
  return this.snapshot();
 }
 snapshot(){return this.cards.map(c=>({...c}))}
 getCase(id){const entry=this.installed.get(id);if(!entry)throw Error('Install this case before opening it');return entry}
 async install(id){const result=await this.library.install(id);await this.reload();return result}
 async importFree(id,raw){const result=await this.library.importFree(id,raw);await this.reload();return result}
 async remove(id){const result=await this.library.remove(id);await this.reload();return result}
}
