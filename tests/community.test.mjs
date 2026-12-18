import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {openCommunity} from '../app/community-entry.mjs';
import {PUBLISHED_CASES,casePackageURL} from '../app/public-case-catalog.mjs';
import {verifyCaseFile} from '../app/case-package.mjs';
import * as engine from '../app/engine.mjs';
const require=createRequire(import.meta.url);
const {parseHTML}=require(process.env.LINKEDOM_PATH||'linkedom');
const {IDBFactory}=require(process.env.FAKE_INDEXEDDB_PATH||'fake-indexeddb');
const folder=new URL('../app/',import.meta.url);
const id='qr-001', raw=await readFile(new URL('downloadable-cases/'+id+'.dtcase.json',folder),'utf8');
const html=await readFile(new URL('index.html',folder),'utf8');
test('only the reviewed draft case is bundled; disputed bytes and foreign paths are rejected',async()=>{
  assert.deepEqual(await readdir(new URL('downloadable-cases/',folder)),[id+'.dtcase.json']);
  assert.deepEqual(PUBLISHED_CASES.map(({id,access})=>[id,access]),[[id,'free']]);
  const item=PUBLISHED_CASES[0];
  const verified=await verifyCaseFile(raw,item.sha256);
  assert.equal(verified.id,id);assert.deepEqual(verified.media,{});
  await assert.rejects(verifyCaseFile(raw+' ',item.sha256),/integrity|checksum|hash/i);
  assert.throws(()=>casePackageURL('../private.json'));
});
test('the text-only case can be completed with the full evidence challenge',async()=>{
  const {pack,truth}=await verifyCaseFile(raw,PUBLISHED_CASES[0].sha256);
  let s=engine.initialState(pack),changed;
  do{
    changed=false;
    for(const r of engine.availableRecords(pack,s)){
      for(const next of engine.leadsFor(pack,s,r.id)){
        s=engine.retrieve(pack,s,next.id,{kind:'reference',sourceId:r.id});changed=true;
      }
    }
  }while(changed);
  for(const r of pack.records){
    if(!engine.isAvailable(pack,s,r.id))s=engine.retrieve(pack,s,r.id,{kind:'index',query:r.indexTerms[0]});
    s=engine.openRecord(pack,s,r.id);
  }
  assert.equal(engine.evaluateVerdict(pack,s,truth).solved,false);
  for(const q of pack.questions)s=engine.setAnswer(pack,s,q.id,truth.answers[q.id]);
  s=engine.setCited(pack,s,s.opened);
  const result=engine.evaluateVerdict(pack,s,truth);
  assert.equal(result.solved,true);assert.equal(result.evidenceChallenge,true);
  assert.equal(engine.restoreSave(pack,engine.exportSave(result.state)).solved,true);
});
test('mounted entry installs locally, opens evidence, and reloads notes and case without another fetch',async()=>{
  const idb=new IDBFactory(),data=new Map([['dt-active-case-v1','untouched-original']]),requests=[];
  const storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k)};
  let allowFetch=true;
  async function mount(){
    const {document,window,Event}=parseHTML(html);
    window.HTMLInputElement.prototype.setSelectionRange=function(){};
    window.HTMLElement.prototype.focus=function(){};
    window.confirm=()=>true;
    const ui=openCommunity({document,window,storage,indexedDB:idb,fetch:async url=>{
      assert.equal(allowFetch,true);
      assert.equal(url,'./downloadable-cases/qr-001.dtcase.json');
      requests.push(url);return new Response(raw);
    }});
    await ui.ready;
    const find=(a,i)=>document.querySelector(`[data-action="${a}"]${i?'[data-id="'+i+'"]':''}`);
    const click=(a,i)=>{const b=find(a,i);assert.ok(b&&!b.disabled,'missing '+a+'/'+i);b.dispatchEvent(new Event('click',{bubbles:true}));};
    return {document,window,Event,ui,click,find};
  }
  let f=await mount();
  f.click('navigate','casefiles');f.click('storeOpen',id);f.click('installBeginCase',id);await f.ui.whenIdle();
  assert.ok(f.ui.getInstalledPack(id));
  f.click('navigate','archive');const record=f.find('open');assert.ok(record);
  record.dispatchEvent(new f.Event('click',{bubbles:true}));
  assert.ok(f.document.querySelector('.record-detail-panel'));
  f.click('navigate','notes');
  const input=f.document.getElementById('notes');
  input.value='Test case note, not a player record';input.dispatchEvent(new f.Event('input',{bubbles:true}));
  assert.equal(f.ui.canLeave(),true);
  assert.equal(data.get('dt-active-case-v1'),'untouched-original');
  f.ui.disposeView();allowFetch=false;
  f=await mount();
  try {
    assert.ok(f.ui.getInstalledPack(id));
    if(!f.find('navigate','notes')){
      f.click('navigate','casefiles');f.click('storeOpen',id);f.click('resumeCase',id);
    }
    f.click('navigate','notes');
    assert.equal(f.document.getElementById('notes').value,input.value);
    assert.equal(requests.length,1);
  } finally {f.ui.disposeView()}
});
