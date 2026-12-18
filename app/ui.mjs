import {renderCaseStore} from './case-storefront.mjs';
import {createAutomaticCaseUpdates,hasStoredCaseProgress} from './automatic-case-updates.mjs';
import {validateCachedCase} from './offline-access.mjs';
import {prepareGuestCopy} from './guest-transfer.mjs';
import {formatStoreOffer} from './store-offer.mjs';
import {referencedNotes,appendNoteReference} from './note-references.mjs';
import {recommendFirstCase,renderPendingReferences,pendingReferenceSources} from './onboarding.mjs';
import {renderRecordToolbar,scrollRecordToStart} from './record-navigation.mjs';
import {saveNativeBlob as nativeExport} from './native-export.mjs';
import * as E from './engine.mjs';
import * as SaveStore from './save-store.mjs';
import * as Identity from './profile-identity.mjs';
import {reviewInvestigatorBackup} from './backup-review.mjs';
import {renderPublicInvestigatorCard} from './share-card.mjs';
import {nextInvestigationStep,archiveReviewProgress} from './investigation-guide.mjs';
import {renderPersonDossier,portraitPresentation} from './person-dossier.mjs';
import {renderEvidenceDocument,renderArchiveCover,archiveImagePresentation,archiveBriefing} from './evidence-document.mjs';
import {formatCaseDateTime,formatEvidenceClockText} from './presentation-time.mjs';
import {THREAD_COLORS,reviewedSources,compareOpenedSources,compareReviewedCrossCheck,safeBoardThreads} from './evidence-board.mjs';
import {InstalledCaseWorkspace} from './case-workspace.mjs';
import {indexedDBCaseRepository} from './case-library.mjs';
import {PUBLISHED_CASES,casePackageURL} from './public-case-catalog.mjs';
import {captureControlFocus,restoreControlFocus} from './focus-continuity.mjs';
import {platformAchievementView,platformRewards} from './platform-progress.mjs';
import {rewardStyle} from './cosmetic-style.mjs';
import {imageViewer,bindImageViewer} from './image-viewer.mjs';
import {renderAutoBackupPanel,createAutoBackupActions} from './automatic-backup-settings.mjs';
import {conclusionReview} from './conclusion-review.mjs';

export function mountUI({document,window,localStorage,repositoryFactory=indexedDBCaseRepository,fetch=(...args)=>globalThis.fetch(...args),confirm=globalThis.confirm?.bind(globalThis),prompt=globalThis.prompt?.bind(globalThis),saveNativeBlob=nativeExport,isolated=false,showDiagnostics=true,connected=null,connectedRecovery=null,automaticSync=null,connectedStore=null,onConnectedRestore=null,onConnectedSwitch=null,onConnectedSignOut=null,chooseMigrationFile=null,choosePortrait=null,guestMode=false,chooseLocalJson=null,stageGuestCopy=null,discardGuestCopy=null,readGuestCopy=null}){
if(connected&&!isolated)throw Error('Connected mode is isolated QA only');
if(connected)localStorage=connected.storage;
let uiClosed=false,diagnosticsActive=false,portraitBusy=false;
const root=document.getElementById('app');
const navRoot=document.getElementById('nav');
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');

const PROFILE_LIST_KEY='dt-profiles-v1',ACTIVE_PROFILE_KEY='dt-active-profile-v1',ACTIVE_CASE_KEY='dt-active-case-v1';
/* Display preferences are per detective, separate from immutable case evidence and saves. */
const DISPLAY_KEY_PREFIX='dt-display-v1-';
const DATE_CHOICES=[['mdy','MM/DD/YYYY'],['dmy','DD/MM/YYYY'],['iso','YYYY-MM-DD'],['long','Month D, YYYY']];
const TIME_CHOICES=[['12','12-hour (9:50 PM)'],['24','24-hour (21:50)']];
function loadDisplayPreferences(profileId){
  let saved={};try{saved=JSON.parse(localStorage.getItem(DISPLAY_KEY_PREFIX+profileId)||'{}')||{}}catch(e){console.warn('Display preferences unavailable',e)}
  return {
    date:DATE_CHOICES.some(x=>x[0]===saved.date)?saved.date:'mdy',
    time:TIME_CHOICES.some(x=>x[0]===saved.time)?saved.time:'12',
    helpOpen:typeof saved.helpOpen==='boolean'?saved.helpOpen:false,
    largeText:typeof saved.largeText==='boolean'?saved.largeText:false,
    highContrast:typeof saved.highContrast==='boolean'?saved.highContrast:false,
    titleId:Identity.DEFAULT_TITLE_ID
  };
}
function formatDateTime(raw){return formatCaseDateTime(raw,displayPrefs)}
function displayCaseText(raw){return formatEvidenceClockText(raw,displayPrefs.time)}
function guidance(heading,body){
  return `<details class="case-guidance" data-help="1" ${displayPrefs.helpOpen?'open':''}><summary><span class="help-icon" aria-hidden="true">?</span><span>${heading}</span><span class="guidance-hint">Tap to ${displayPrefs.helpOpen?'hide':'show'}</span></summary><div class="guidance-body">${body}</div></details>`;
}

function allProfiles(){return Identity.listProfiles(localStorage)}
let activeProfileId=localStorage.getItem(ACTIVE_PROFILE_KEY)||'default';
if(!allProfiles().some(p=>p.id===activeProfileId))activeProfileId='default';
let displayPrefs=loadDisplayPreferences(activeProfileId);
function updateDisplayPrefs(changes){displayPrefs={...displayPrefs,...changes};localStorage.setItem(DISPLAY_KEY_PREFIX+activeProfileId,JSON.stringify(displayPrefs));render()}

/* B26: no executable cases or unpublished solution data are loaded at startup.
 * IndexedDB contains installed packages; localStorage keeps investigation saves separately.
 */
let autoCaseUpdates=null,workspace=null,catalog=[],libraryCards=[],installedMedia={};
let activeCaseId=null,pack=null,truth=null;
let key=null,libraryStatus='Loading the local case library…',libraryBusy=false,connectionRefreshPending=false;
const requestConnectionRefresh=()=>{if(uiClosed||diagnosticsActive||savePending||unreadableCase)return;if(libraryBusy||cloudBusy){connectionRefreshPending=true;return}connectionRefreshPending=false;void syncLibrary()};
const flushConnectionRefresh=()=>{if(connectionRefreshPending&&!libraryBusy&&!cloudBusy)requestConnectionRefresh()};
const getCase=id=>workspace.getCase(id);
const listCases=()=>catalog;
const caseKey=()=>pack?(activeProfileId==='default'?`dt-alpha-${pack.id}`:`dt-alpha-${activeProfileId}-${pack.id}`):null;
const backupCaseIds=()=>connected?[...new Set([...PUBLISHED_CASES.map(c=>c.id),...libraryCards.map(c=>c.id)])]:PUBLISHED_CASES.map(c=>c.id);
/* Preserve saves for temporarily uninstalled catalog cases in investigator backups.
 * This fallback only checks the envelope and case ID; deep evidence validation
 * is deferred until the matching verified case package is reinstalled.
 */
function verifyBackupCase(id,raw){
 if(workspace?.installed.has(id))return E.restoreSave(getCase(id).pack,raw);
 const value=JSON.parse(raw);
 if(value?.product!=='detective-terminal'||value?.format!==1||value?.state?.caseId!==id||value.state?.schema!==1)
  throw Error('Uninstalled case snapshot has an invalid envelope');
 return value.state;
}
let unreadableCase=false,savePending=false;
function loadCaseState(){
  unreadableCase=false;savePending=false;
  const indicator=document.getElementById('saveIndicator');if(indicator){indicator.textContent='Offline local save';delete indicator.dataset.saveStatus}
  if(!pack)return null;
  try{
    const entry=SaveStore.readCaseSnapshot(localStorage,key,raw=>E.restoreSave(pack,raw));
    if(entry.source!=='new'&&entry.source!=='primary')console.warn('Recovered case from',entry.source);
    return entry.value||E.initialState(pack);
  }catch(e){console.warn('Case save unreadable; preserving original storage value for recovery',e);unreadableCase=true;return E.initialState(pack)}
}
let state=loadCaseState();
let navigationRevision=0;
let pane='desktop'; // The approved startup reveals the live four-app workstation. Resume is separate.
let pickedRecord=state?.lastRecordId??null;
let query='',indexQuery='',recordType='all',sortOrder='id',folderFilter='all',bookmarkedOnly=false,reviewFilter='all',libraryFilter='all',collectionFilter='all';
let storeTab='free',storeSelected=null;
function resetCaseFilters(){query='';indexQuery='';recordType='all';sortOrder='id';folderFilter='all';bookmarkedOnly=false;reviewFilter='all';}
function filteredEvidence(){return E.searchRecords(pack,state,{q:query,type:recordType,sort:sortOrder,folder:folderFilter,bookmarked:bookmarkedOnly}).filter(r=>reviewFilter==='all'||state.opened.includes(r.id)===(reviewFilter==='reviewed'));}
let message='',errorMessage='',resultMessage='',reviewFromConclusion=false;
let pendingRestore=null,restoreBackupRaw='',restoreSafetyExported=false;
// Board interaction choices are temporary UI only, never verdict evidence or case save data.
let pendingBoardPin=null,boardColor='red',compareA='',compareB='',compareOpen=false;
const STARTED_PREFIX='dt-started-v1-';
const startedKey=(profileId,caseId)=>`${STARTED_PREFIX}${profileId}-${caseId}`;
function hasStartedCase(id=activeCaseId){
  const k=startedKey(activeProfileId,id);
  if(localStorage.getItem(k)==='1')return true;
  const savedId=activeProfileId==='default'?`dt-alpha-${id}`:`dt-alpha-${activeProfileId}-${id}`;
  try{
    if(!workspace?.installed.has(id))return false;
    const entry=getCase(id);
    const found=SaveStore.readCaseSnapshot(localStorage,savedId,raw=>E.restoreSave(entry.pack,raw));
    if(!found.value)return false;
    const snapshot=found.value;
    return snapshot.solved||snapshot.opened.length>0||snapshot.retrieved.length>0||snapshot.notes.trim().length>0||snapshot.bookmarks.length>0;
  }catch(e){return false}
}
const markStarted=()=>{if(activeCaseId)localStorage.setItem(startedKey(activeProfileId,activeCaseId),'1')};
function isCaseSolved(id){
  if(id===activeCaseId)return Boolean(state.solved);
  try{
    if(!workspace?.installed.has(id))return false;
    const entry=getCase(id);
    const otherKey=activeProfileId==='default'?`dt-alpha-${id}`:`dt-alpha-${activeProfileId}-${id}`;
    const snapshot=SaveStore.readCaseSnapshot(localStorage,otherKey,raw=>E.restoreSave(entry.pack,raw));
    return Boolean(snapshot.value?.solved);
  }catch(e){return false}
}
function resumeInvestigation(){
  if(unreadableCase){pane='overview';render();return}
  if(!pack||!hasStartedCase()){pane='casefiles';render();return}
  let view=state.lastView||'overview';
  if(!['overview','archive','record','people','locations','timeline','board','notes','accuse'].includes(view))view='overview';
  pane=view;pickedRecord=view==='record'?state.lastRecordId:null;
  render();
}
const available=()=>E.availableRecords(pack,state);
const record=id=>pack.records.find(r=>r.id===id);
const showToast=text=>{message=text;errorMessage=''};
const localSaveNotice=()=>'<div class="note error" role="alert" data-local-save-notice>Progress not saved. Keep the app open, retry saving, or use Export Save to preserve the current case.<button data-action="retryLocalSave">Retry Save</button></div>';
const persistCase=()=>{
 const indicator=document.getElementById('saveIndicator');
 if(unreadableCase)throw Error('Existing investigation save is unreadable. Original data preserved.');
 try{SaveStore.writeCaseSnapshot(localStorage,key,E.exportSave(state),raw=>E.restoreSave(pack,raw));savePending=false;root.querySelector('[data-local-save-notice]')?.remove();try{Identity.recordPlatformProgress(localStorage,activeProfileId,pack,state)}catch(_){/* Retry from persisted snapshot during library/profile recovery. */}if(indicator){indicator.textContent='Saved locally ✓';indicator.dataset.saveStatus='ok'}return true}
 catch(e){savePending=true;if(!root.querySelector('[data-local-save-notice]'))root.insertAdjacentHTML('afterbegin',localSaveNotice());if(indicator){indicator.textContent='NOT SAVED — use Export Save';indicator.dataset.saveStatus='error'}throw e}
};
const change=(next,toast='')=>{state=next;persistCase();if(toast)showToast(toast);render()};
const fail=e=>{message='';errorMessage=e?.message||String(e);render()};
const renderActions=(buttons)=>buttons.map(x=>`<button data-action="${esc(x.action)}" ${x.id?`data-id="${esc(x.id)}"`:''} class="${esc(x.className||'small')}">${esc(x.label)}</button>`).join('');
/* B07 navigation contract: four case tools, with research categories inside CASE.
 * Desktop app screens don't display in-case tools.
 */
const caseViews=new Set(['overview','archive','record','people','locations','timeline']);
function nav(){
 if(pane==='desktop'){navRoot.innerHTML='';return}
 if(['casefiles','profile','settings','dispatch'].includes(pane)){
   navRoot.innerHTML='<button class="navbtn desktop-return" data-action="navigate" data-id="desktop">← Workstation</button>';
   return;
 }
 const action=(id,label,selected)=>`<button data-action="navigate" data-id="${id}" class="navbtn ${selected?'active':''}" ${selected?'aria-current="page"':''}>${label}</button>`;
 const caseActive=caseViews.has(pane);
 navRoot.innerHTML=`<div class="case-nav-top"><button class="navbtn desktop-return" data-action="navigate" data-id="desktop">← Workstation</button><span class="case-nav-file">${esc(pack.title)}</span></div>
 <div class="case-main-tabs" role="group" aria-label="Investigation tools">${action('overview','CASE',caseActive)}${action('board','BOARD',pane==='board')}${action('notes','NOTES',pane==='notes')}${action('accuse','ACCUSE',pane==='accuse')}</div>
 ${caseActive?`<div class="case-subtabs" role="group" aria-label="Case research">${[['overview','Overview'],['archive','Evidence'],['people','People'],['locations','Scenes'],['timeline','Timeline']].map(([id,name])=>action(id,name,pane===id||(pane==='record'&&id==='archive'))).join('')}</div>`:''}`;
}
const title=t=>`<h2>${esc(t)}</h2>`;
const activeProfile=()=>allProfiles().find(p=>p.id===activeProfileId)||allProfiles()[0];
const profileRecord=()=>Identity.ensureProfile(localStorage,activeProfileId,activeProfile().name);
function titleFor(id=profileRecord().equippedTitleId){return Identity.titleName(id)}
function badgeName(caseId){try{return getCase(caseId).pack.title}catch(e){return PUBLISHED_CASES.find(c=>c.id===caseId)?.title||'Archived Investigation'}}
// Reconcile real B06/B07 closed saves once, without trusting a stored 'solved' flag alone.
// E.evaluateVerdict rechecks recorded answers and opened evidence against authored truth.
function reconcileExistingAwards(){
 if(!workspace)return;
 for(const item of catalog){try{
  const {pack:source,truth:answer}=getCase(item.id);
  const sourceKey=activeProfileId==='default'?`dt-alpha-${item.id}`:`dt-alpha-${activeProfileId}-${item.id}`;
  const existing=SaveStore.readCaseSnapshot(localStorage,sourceKey,raw=>E.restoreSave(source,raw));
  if(existing.value)Identity.recordPlatformProgress(localStorage,activeProfileId,source,existing.value);
  if(existing.value?.solved){
   Identity.grantAcceptedCase(localStorage,activeProfileId,source,answer,existing.value,E.evaluateVerdict,globalThis.crypto,getCase(item.id).achievement);
   if(E.evaluateEvidenceChallenge(source,existing.value,answer))
    Identity.grantEvidenceChallenge(localStorage,activeProfileId,source,answer,existing.value,E.evaluateEvidenceChallenge,globalThis.crypto);
  }
 }catch(e){console.warn('Existing case award skipped; case progress preserved',item.id,e.message)} }
 try{Identity.recordPlatformProgress(localStorage,activeProfileId)}catch(_){/* Preserve existing profile if storage is unavailable. */}
}

function identityPortrait(profile,small=false){
 if(profile.avatarId==='portrait'&&Identity.validPortraitURI(profile.portraitDataUrl)){
  return `<img class="investigator-personal-portrait ${small?'personal-small':''}" src="${esc(profile.portraitDataUrl)}" alt="Investigator-selected local portrait" loading="lazy">`;
 }
 return avatarMark(profile.avatarId,small);
}
async function localPortraitToWebP(file){
 if(!file||!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5_000_000)
  throw Error('Select a JPEG, PNG or WebP picture under 5 MB');
 const url=URL.createObjectURL(file),img=new Image();
 try{
  await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('Could not read this picture'));img.src=url});
  if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth>9000||img.naturalHeight>9000)throw Error('Picture dimensions are not supported');
  const canvas=document.createElement('canvas');canvas.width=320;canvas.height=330;
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('Unable to crop the picture on this device');
  ctx.fillStyle='#0b1b2a';ctx.fillRect(0,0,320,330);
  const scale=Math.max(320/img.naturalWidth,330/img.naturalHeight),w=img.naturalWidth*scale,h=img.naturalHeight*scale;
  ctx.drawImage(img,(320-w)/2,(330-h)/2,w,h);
  const result=canvas.toDataURL('image/webp',0.75);
  if(!Identity.validPortraitURI(result))throw Error('Processed portrait is too large; choose a smaller picture');
  return result;
 }finally{URL.revokeObjectURL(url)}
}
function avatarMark(id,small=false){
  const tone={silhouette:'#799f9b',field:'#c4a96f',archive:'#8398c5',analyst:'#a6b98d'}[id]||'#799f9b';
  return `<svg class="avatar-symbol ${small?'avatar-small':''}" viewBox="0 0 100 100" role="img" aria-label="${esc(Identity.AVATARS.find(x=>x.id===id)?.label||'Investigator avatar')}"><circle cx="50" cy="50" r="46" fill="#112731" stroke="${tone}" stroke-width="2"/><circle cx="50" cy="36" r="16" fill="${tone}"/><path d="M19 76c3-19 17-27 31-27s28 8 31 27" fill="${tone}"/><path d="M28 78h44" stroke="#deb981" stroke-width="3"/>${id==='field'?'<path d="M29 29h42M36 22h28" stroke="#e7c17e" stroke-width="4"/>':''}${id==='archive'?'<rect x="34" y="28" width="32" height="11" rx="3" fill="none" stroke="#102431" stroke-width="2"/>':''}${id==='analyst'?'<path d="M34 37h32" stroke="#112731" stroke-width="3"/>':''}</svg>`;
}

function desktopIcon(id){
 const shapes={
  casefiles:'<path d="M7 22V14h17l6 6h27v30H7z"/><path d="M7 28h50"/><circle cx="44" cy="42" r="9"/><path d="M50 48l7 8"/>',
  dispatch:'<rect x="7" y="17" width="50" height="34" rx="3"/><path d="M8 21l24 19 24-19"/><path d="M19 46l8-7M46 46l-8-7"/>',
  profile:'<rect x="12" y="12" width="40" height="42" rx="3"/><circle cx="27" cy="29" r="7"/><path d="M16 45c2-8 20-8 22 0M40 24h8M40 31h7M40 38h8"/><path d="M22 10h20"/>',
  settings:'<circle cx="32" cy="32" r="10"/><path d="M27 7h10l2 8 6 3 8-3 5 9-6 6v7l6 6-5 9-8-3-6 3-2 8H27l-2-8-6-3-8 3-5-9 6-6v-7l-6-6 5-9 8 3 6-3z"/>'
 };
 return `<svg class="desktop-tile-svg" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes[id]||''}</svg>`;
}
function desktop(){
  const started=pack&&hasStartedCase();const complete=Boolean(state?.solved);const person=profileRecord();
  // Reuse the already bundled header logo for the dynamically rendered desktop.
  // The native WebView must not parse a 1.7 MB image URL through innerHTML.
  // Copy the already-loaded header image onto the desktop element after rendering.
  const tiles=[
    ['casefiles','Case Files','Investigations and archived files'],
    ['dispatch','Dispatch','Messages and assignments'],
    ['profile','Profile','Your investigator identity'],
    ['settings','Settings',connected?'Preferences and cloud backup':'Preferences and local data']
  ];
  return `<section class="desktop" aria-label="Detective Terminal desktop">
    <div class="desktop-wallpaper" aria-hidden="true"></div>
    <div class="desktop-content">
      <div class="desktop-heading"><img alt="" class="desktop-logo" width="112" height="112"><div><span class="desktop-kicker">PRIVATE INVESTIGATIVE SYSTEM</span><h2>DETECTIVE TERMINAL</h2><p>INVESTIGATIVE WORKSTATION</p></div></div>
      <div class="desktop-app-grid" role="group" aria-label="Desktop applications">${tiles.map(([id,label,description])=>`<button class="desktop-app" data-action="navigate" data-id="${id}" aria-label="${label}: ${description}"><span class="desktop-app-icon" aria-hidden="true">${desktopIcon(id)}</span><strong>${label}</strong><small>${description}</small></button>`).join('')}</div>
      <section class="desktop-resume" aria-label="Continue investigation">
        <div><span class="desktop-kicker">ACTIVE DUTY</span><h3>${started&&!complete?esc(pack.title):complete?'Case closed — review records':'No active investigation'}</h3>
        <p>${started&&!complete?'Return to the precise point you left this case.':complete?'Review your solved file or request another investigation.':'Your assigned cases appear in Case Files. Opening a new case begins your investigation.'}</p>
        ${!catalog.some(c=>hasStartedCase(c.id))?'<div class="first-investigation-guide" aria-label="Getting started"><strong>NEW INVESTIGATOR?</strong><ol><li>Choose your name and avatar in Profile.</li><li>Open Case Files and begin an investigation.</li><li>Read documents, follow clues, then submit your conclusion.</li></ol><small>No timers. Your progress saves automatically.</small></div>':''}</div>
        <button class="primary" data-action="${started?'resumeCase':'navigate'}" ${started?'':'data-id="casefiles"'}>${started?'Continue Investigation':'Open Case Files'}</button>
      </section>
    </div>
    <footer class="desktop-user" aria-label="Active investigator"><span aria-hidden="true">♙</span> ACTIVE USER <strong>${esc(titleFor(person.equippedTitleId).toUpperCase())}</strong> <span class="desktop-user-separator">/</span> ID: <strong>${esc(person.displayName)}</strong><button data-action="navigate" data-id="profile">Edit Profile</button>${connected?'<button data-action="navigate" data-id="settings">Cloud Backup</button>':''}</footer>
  </section>`;
}
function casefiles(){
 const earned=new Set(profileRecord().solvedCaseIds);
 const info=c=>{const row=connected?.info(c.id),allowed=connected?Boolean(row?.owned):c.access==='free';const offer=!connected?.offline&&!allowed?connectedStore?.offer?.(c.id):null;return {allowed,started:hasStartedCase(c.id),earned:earned.has(c.id)||(c.installed&&isCaseSolved(c.id)),bytes:row?.bytes,testOffer:Boolean(connectedStore&&offer&&!allowed),offerText:offer?formatStoreOffer(offer):''};};
 return renderCaseStore({cards:libraryCards,tab:storeTab,selected:storeSelected,info,busy:libraryBusy,offline:Boolean(connected?.offline),libraryStatus,connected:Boolean(connected),guestMode:guestMode,canRestore:Boolean(connectedStore)});
}
function dispatch(){if(!pack)return `<section class="panel">${title('Dispatch')}<p>No active case. Visit Case Files to install an investigation or import a trusted download.</p><button class="primary" data-action="navigate" data-id="casefiles">Open Case Files</button></section>`;const t=E.summary(pack,state);return `<section class="panel">${title('Dispatch')}<p class="hint">Investigation status and archive progress.</p><div class="grid"><div class="mini"><b>Active case</b><p>${esc(pack.title)}</p></div><div class="mini"><b>Archive discovered</b><p>${t.available} / ${t.totalRecords} records</p></div><div class="mini"><b>Reviewed</b><p>${t.opened} / ${t.totalRecords} archive records</p></div><div class="mini"><b>Reconstruction</b><p>${t.solved?'Accepted':'Still open'}</p></div></div><div class="actions"><button data-action="navigate" data-id="overview" class="primary">Continue Investigation</button><button data-action="navigate" data-id="archive">Open Evidence</button></div></section>`;}
function profile(){
 const p=profileRecord();
 const complete=p.solvedCaseIds.map(id=>({id,name:badgeName(id)}));
 const evidenceAwards=(p.earnedEvidenceChallenges??[]).map(id=>({id,name:badgeName(id)}));
 const evidenceBadges=evidenceAwards.map(c=>`<article class="earned-badge" aria-label="Achievement: supporting evidence challenge, ${esc(c.name)}"><span class="earned-badge-symbol" aria-hidden="true">✧</span><span><strong>EVIDENCE SPECIALIST</strong><small>${esc(c.name)} · Optional challenge completed</small></span></article>`).join('');
 const platform=platformAchievementView(p);
 const progressAwards=platform.map(award=>`<article class="earned-badge ${award.earned?'':'locked-achievement'}" aria-label="${esc(award.label)} — ${award.earned?'earned':'locked'}"><span class="earned-badge-symbol" aria-hidden="true">${award.earned?'✦':award.secret?'?':'○'}</span><span><strong>${esc(award.label)}</strong><small>${esc(award.description)}</small><small>${award.earned?'Earned':'Not yet earned'}${award.reward?' · '+esc(award.reward.label):''}</small></span></article>`).join('');
 const caseCollectibles=[...(p.earnedCaseCosmetics??[]).flatMap(row=>row.achievement.rewards.map(reward=>({caseId:row.caseId,caseName:badgeName(row.caseId),achievementLabel:row.achievement.label,...reward}))),...platformRewards(p).map(r=>({...r,caseName:'Platform achievement'}))];
 const collectibles=caseCollectibles.map(reward=>{const supported=rewardStyle(reward.type,reward.id),equipped=p.equippedBorderId===reward.id||p.equippedThemeId===reward.id;return `<article class="earned-badge" aria-label="Unlocked case collectible: ${esc(reward.label)}"><span class="earned-badge-symbol" aria-hidden="true">✧</span><span><strong>${esc(reward.label)}</strong><small>${esc(reward.type.toUpperCase())} · ${esc(reward.caseName)} · ${equipped?'Equipped':'Earned'}</small></span>${supported?`<button class="small" data-action="equipCollectible" data-id="${esc(reward.id)}" data-slot="${reward.type}" aria-pressed="${equipped}">${equipped?'Unequip':'Equip'}</button>`:'<small>Collected · style not yet available</small>'}</article>`;}).join('');
 const awards=complete.map(c=>`<article class="earned-badge" aria-label="Achievement: case closed, ${esc(c.name)}"><span class="earned-badge-symbol" aria-hidden="true">✦</span><span><strong>CASE CLOSED</strong><small>${esc(c.name)}</small></span><label class="showcase-choice"><input type="checkbox" data-showcase="${esc(Identity.badgeIdForCase(c.id))}" ${p.showcasedBadgeIds.includes(Identity.badgeIdForCase(c.id))?'checked':''}><span>Show pin on shared ID</span></label></article>`).join('');
 return `<section class="panel investigator-profile" aria-label="Investigator identity card">${title('Detective Profile')}
 <p class="hint">Your in-game investigator credential. Your private save identifier is not displayed on this card.</p>
 <div class="investigator-id-card public-polished-id ${p.equippedBorderId==='border_quarry_road'?'earned-field-frame':p.equippedBorderId==='border_ashwick_signal'?'earned-signal-frame':p.equippedBorderId==='border_calder_ledger'?'earned-calder-frame':p.equippedBorderId==='border_alder_cove'?'earned-atlantic-frame':p.equippedBorderId==='border_midnight_mischief'?'earned-winter-frame':p.equippedBorderId==='border_winter_lantern'?'earned-lantern-frame':p.equippedBorderId==='border_platform_analyst'?'earned-analyst-frame':''} ${p.equippedThemeId?'earned-gallery-theme':''}" aria-label="Detective Terminal investigator credential">
   <header class="credential-header"><span>DETECTIVE TERMINAL</span><span class="credential-seal" aria-hidden="true">✦</span></header>
   <p class="credential-kicker">INVESTIGATIVE WORKSTATION · IN-GAME CREDENTIAL</p>
   <div class="credential-identity"><div class="credential-portrait">${identityPortrait(p)}</div>
   <div class="credential-fields"><div class="credential-label">REGISTERED INVESTIGATOR</div><div class="credential-name">${esc(p.displayName)}</div><div class="credential-label">AUTHORIZED TITLE</div><div class="credential-title">${esc(titleFor(p.equippedTitleId).toUpperCase())}</div></div></div>
   ${p.showcasedBadgeIds.length?`<div class="credential-merit-pins" role="img" aria-label="${p.showcasedBadgeIds.length} displayed merit pins">${p.showcasedBadgeIds.map(()=>'<span aria-hidden="true">✦</span>').join('')}</div>`:''}
   <footer class="credential-footer"><span>AUTHORIZED COLD CASE INVESTIGATOR</span><span>DT · ${complete.length} CLOSED</span></footer>
 </div>
 <div class="actions public-card-action"><button data-action="savePublicCard" class="primary" aria-label="Save public-safe investigator card as a PNG image">Save Shareable ID Image</button></div>
 <p class="hint">Your shared image includes your chosen name, selected avatar or personal portrait, equipped title and appearance, closed-case count and up to three optional generic merit pins. It never shows case names, hidden identity IDs or solutions. No QR until the official game download page exists.</p>
 <form id="investigatorProfileForm" class="profile-edit" novalidate><h3>Customize your identification</h3>
 <label for="investigatorDisplayName">Display name</label><input id="investigatorDisplayName" maxlength="64" required value="${esc(p.displayName)}" placeholder="Choose your investigator name" autocomplete="nickname">
 <p class="avatar-group-label" id="investigatorAvatarLabel">Choose an avatar</p><div class="avatar-options" role="radiogroup" aria-labelledby="investigatorAvatarLabel">
 ${Identity.AVATARS.map(a=>`<label class="avatar-option"><input type="radio" name="investigatorAvatar" value="${esc(a.id)}" ${p.avatarId===a.id?'checked':''}><span>${avatarMark(a.id,true)}<small>${esc(a.label)}</small></span></label>`).join('')}
 ${p.portraitDataUrl?`<label class="avatar-option"><input type="radio" name="investigatorAvatar" value="portrait" ${p.avatarId==='portrait'?'checked':''}><span><img class="personal-small" src="${esc(p.portraitDataUrl)}" alt="My personal photo"><small>My photo</small></span></label>`:''}
 </div>
 <div class="local-portrait-tools"><label for="investigatorPortraitFile">Add a personal portrait (optional)</label>
 ${choosePortrait?`<button type="button" id="investigatorPortraitFile" data-action="choosePersonalPortrait" ${portraitBusy?'disabled':''}>${portraitBusy?'Selecting photo…':'Choose Photo'}</button>`:'<input id="investigatorPortraitFile" type="file" accept="image/jpeg,image/png,image/webp" aria-describedby="portraitPrivacyNotice">'}
 <p id="portraitPrivacyNotice" class="hint">Your image is cropped on this device and saved locally with this investigator, including in private JSON backups. If you enable private cloud backup or deliberately export a backup, the portrait is included. Use an illustrated avatar to hide your saved photo.</p>
 ${p.portraitDataUrl?'<button type="button" data-action="removePersonalPortrait" class="small">Remove saved personal photo</button>':''}</div>
 <fieldset class="investigator-titles"><legend>Investigator title</legend>
 ${Identity.TITLES.map(t=>{const unlocked=p.solvedCaseIds.length>=t.minClosed;return `<label class="investigator-title-choice"><input type="radio" name="investigatorTitle" value="${esc(t.id)}" ${p.equippedTitleId===t.id?'checked':''} ${unlocked?'':'disabled'}><span>${esc(displayCaseText(t.label))}</span><small>${unlocked?(t.minClosed?'Earned':'Default'):`Locked · ${t.minClosed} cases closed`}</small></label>`}).join('')}
 </fieldset>
 <div class="actions"><button class="primary" type="submit">Save My Badge</button></div>

 </form><hr><section class="profile-achievements" aria-label="Platform achievements"><h3>Investigator milestones <span class="pill">${platform.filter(x=>x.earned).length} / ${platform.length} earned</span></h3><p class="hint">These are permanent achievements from ordinary detective work. Nothing is required beyond solving the case; optional milestones never block your investigation.</p><div class="earned-badge-grid">${progressAwards}</div></section><section class="profile-achievements" aria-label="Investigator achievements"><h3>Case achievements <span class="pill">${complete.length} earned</span></h3>
 <p class="hint">Every supported case closure earns a permanent achievement. Choose up to three pins for your optional shareable ID. The exported pins have no case names or spoilers.</p><p class="caption" aria-live="polite">${p.showcasedBadgeIds.length} of 3 showcase pins chosen.</p>
 <div class="earned-badge-grid">${awards||'<p class="hint">No cases closed yet. Your first completed investigation will earn a badge here.</p>'}</div>
 </section><section class="profile-achievements" aria-label="Optional supporting-evidence achievements"><h3>Evidence Specialist challenges <span class="pill">${evidenceAwards.length} earned</span></h3><p class="hint">Solve a case first; then cite reviewed records covering every deduction to earn the optional Evidence Specialist achievement. There is no penalty for skipping this challenge.</p><div class="earned-badge-grid">${evidenceBadges||'<p class="hint">No optional evidence challenges earned yet.</p>'}</div>
 </section><section class="profile-achievements" aria-label="Unlocked case collectibles"><h3>Collectible rewards <span class="pill">${caseCollectibles.length} earned</span></h3><p class="hint">Every solved case grants a special collectible. Certain investigator milestones also unlock rewards. Collected borders, themes, titles and badges are permanently saved with your investigator. Equip or remove an earned frame or theme at any time. Themes change your workstation; frames change your credential. Your collection is never consumed. Other collectible types remain saved until their presentation is available.</p><div class="earned-badge-grid">${collectibles||'<p class="hint">Solve a case to discover your first collectible reward.</p>'}</div></section><hr><h3>${connected?'Connected investigator':'Other investigators on this device'}</h3>
 ${allProfiles().map(x=>`<div class="mini between"><div><strong>${esc(x.name)}</strong> ${x.id===activeProfileId?'<span class="pill">Active</span>':''}</div><button data-action="switchProfile" data-id="${esc(x.id)}" ${x.id===activeProfileId?'disabled':''}>Use Profile</button></div>`).join('')}
 <div class="actions">${connected?'':'<button data-action="createProfile" class="primary">Create Another Investigator</button>'}</div>
 <hr><h3>Backups and recovery</h3><p class="hint">Your complete private investigator backup includes the badge, achievements, notes and all case saves. Save the JSON file somewhere secure. A shareable badge picture is NOT a progress backup.</p>
 <div class="actions"><button data-action="navigate" data-id="settings">Open Backup &amp; Restore</button></div>
 </section>`;
}
function recoverySummary(){
 if(!pack)return 'No active case; installed case downloads and progress are stored separately.';
 try{
  const reports=SaveStore.inspectCaseRecovery(localStorage,key,raw=>E.restoreSave(pack,raw));
  const primary=reports[0]?.status;
  if(primary==='valid')return 'Current case save is readable.';
  if(reports.slice(1,3).some(r=>r.status==='valid'))return 'Older recovery detected. Export an investigator backup before making further changes.';
  if(reports.every(r=>r.status==='missing'))return 'No saved case yet. Your first discovery creates one.';
  return 'This case has unreadable saves. Do not clear app data; contact support or preserve a copy.';
 }catch{return 'Save status unavailable; keep your backup file safe.'}
}
function restorePanel(){
 if(!pendingRestore)return '';
 const r=pendingRestore;
 return `<section class="restore-review" role="region" aria-label="Review investigator backup"><h3>Review backup before restoring</h3>
 <p class="hint">Nothing has been changed yet. Check this file and choose whether to continue.</p>
 <dl class="restore-details"><div><dt>Investigator</dt><dd>${esc(r.displayName)}</dd></div><div><dt>Backup date</dt><dd>${esc(r.exportDate)}</dd></div><div><dt>Cases with saves</dt><dd>${r.caseCount}</dd></div><div><dt>Case badges</dt><dd>${r.closedCases}</dd></div></dl>
 ${r.salvagedCases?`<p class="restore-warning" role="status">${r.salvagedCases} damaged case save(s) will be repaired using readable older recovery copies. The damaged originals are preserved.</p>`:''}
 ${r.action==='replace'?`<p class="restore-warning" role="alert">This backup belongs to an investigator already on this device. Restoring it will REPLACE that investigator’s current case progress and profile. Other investigators are not affected.</p>
 <button data-action="backupBeforeRestore" class="primary">1. Download my current investigator backup</button>
 <p class="caption" aria-live="polite">${restoreSafetyExported?'Backup saved. Check the exported JSON file before continuing.':'Download and keep a separate copy before replacing any progress.'}</p>
 <label class="restore-acknowledge"><input id="restoreAcknowledgement" type="checkbox"> I saved my existing backup and understand this investigator’s current progress will be replaced.</label>`
 :'<p class="hint">This investigator is not on this device. The backup will be added as another profile; existing investigators will remain untouched.</p>'}
 <div class="actions"><button class="primary" data-action="confirmInvestigatorRestore">${r.action==='replace'?'2. Replace Investigator from Backup':'Add Investigator from Backup'}</button><button data-action="cancelInvestigatorRestore">Cancel — Keep Current Data</button></div></section>`;
}
const autoPanel=automaticSync?createAutoBackupActions({controls:automaticSync,confirm,render:()=>render()}):null;
let cloudStatus=null,cloudReview=null,cloudKind=null,cloudMessage='Cloud backup is optional. Check its status below; sign in online to enable it.',cloudBusy=false;
function cloudPanel(){if(!connectedRecovery)return connected?'<hr><section aria-label="Cloud backup"><h3>Cloud Backup</h3><p class="hint">Cloud controls are not available in this session. Reopen the connected game and sign in again; your local saves are retained.</p></section>':'';const disabled=cloudBusy||autoPanel?.busy||automaticSync?.status.busy||connected?.offline;const attr=disabled?'disabled':'';return `<hr><section aria-label="Cloud backup"><h3>Cloud Backup</h3><p class="hint" role="status">${esc(cloudMessage)}</p>${connected?.offline?'<p class="note">Connection unavailable. Renew Google Sign-In or reconnect. Local progress is retained.</p>':''}${cloudStatus?`<p>Cloud backup: ${cloudStatus.enabled?'Enabled':'Disabled'}${cloudStatus.bytes?' · '+esc(cloudStatus.updatedAt||'Saved backup')+' · '+(cloudStatus.bytes/1000000).toFixed(2)+' MB':' · No saved backup'}</p>`:''}<div class="actions"><button data-action="cloudStatus" ${attr}>Check Cloud Backup</button>${readGuestCopy?`<button data-action="cloudGuestMigration" ${attr}>Copy Guest Progress from This Device</button>`:''}${chooseMigrationFile?`<button data-action="cloudMigration" ${attr}>Copy Existing Offline Investigator</button>`:''}${cloudStatus?`<button data-action="cloudConsent" ${attr}>${cloudStatus.enabled?'Disable & Delete Cloud Backup':'Enable Cloud Backup'}</button>`:''}${automaticSync?.enableRoutine&&!automaticSync.status.routine?`<button class="primary" data-action="cloudAutoEnable" ${attr}>Enable Automatic Cloud Saving</button>`:''}${cloudStatus?.enabled?`<button data-action="cloudPreviewUpload" ${attr}>Review Backup Upload</button>${cloudStatus.bytes?`<button data-action="cloudPreviewRestore" ${attr}>Review Cloud Restore</button>`:''}`:''}<button data-action="cloudSafetyExport" ${cloudBusy?'disabled':''}>Export Previous Local Backup</button></div>${cloudReview?`<section class="restore-review"><h3>${cloudKind==='migration'?'Review Offline Investigator Copy':cloudKind==='restore'?'Review Cloud Restore':'Review Cloud Upload'}</h3><p>${esc(cloudReview.summary.displayName)} · ${cloudReview.summary.caseCount} cases with saves · ${cloudReview.summary.closedCases} cases closed · ${esc(cloudReview.summary.exportDate)}</p><p>Local progress: ${cloudReview.localSummary.caseCount} cases with saves · ${cloudReview.localSummary.closedCases} cases closed.</p><p class="restore-warning">${cloudKind==='migration'?'Copies the selected backup into this empty Google-linked investigator. The original file is kept. Nothing is uploaded yet.':cloudKind==='restore'?'This replaces current local progress after retaining a separate recovery copy.':'This sends your private investigator profile, preferences and case progress to the cloud. An existing cloud backup will be replaced.'}</p><button class="primary" data-action="cloudCommit" ${attr}>${cloudKind==='migration'?'Confirm Copy':cloudKind==='restore'?'Confirm Restore':'Confirm Upload'}</button><button data-action="cloudCancel" ${cloudBusy?'disabled':''}>Cancel</button></section>`:''}</section>`;}
async function cloudAction(action){if(!connectedRecovery||cloudBusy||autoPanel?.busy||automaticSync?.status.busy)return;autoPanel?.invalidate();cloudBusy=true;render();try{switch(action){
case 'cloudStatus':cloudReview=null;cloudStatus=await connectedRecovery.status();cloudMessage='Cloud backup status checked.';break;
case 'cloudConsent':if(!cloudStatus)throw Error('Check backup status first');if(!confirm(cloudStatus.enabled?'Disable cloud backup and delete its active saved copy? Local saves will stay.':'Enable private cloud backup? Uploads require separate confirmation.'))break;cloudStatus=await connectedRecovery.setConsent(!cloudStatus.enabled,cloudStatus.revision);cloudReview=null;cloudMessage=cloudStatus.enabled?'Cloud backup enabled. Nothing uploaded yet.':'Cloud backup disabled; local progress kept.';break;
case 'cloudAutoEnable':{if(!confirm('Enable automatic cloud saving for this investigator when connected and signed in?'))break;cloudStatus=await connectedRecovery.status();if(!cloudStatus.enabled)cloudStatus=await connectedRecovery.setConsent(true,cloudStatus.revision);const result=await automaticSync.enableRoutine();cloudMessage=result.state==='scheduled'?'Automatic cloud saving enabled. Local progress is always retained.':'Cloud progress needs review. Local saves retained.';break;}
case 'cloudGuestMigration':{if(!readGuestCopy||!workspace||libraryBusy)throw Error('Guest copy unavailable');if(!confirm('Review the guest investigator copied on this device? Only copy your own progress into this account.'))break;cloudStatus=await connectedRecovery.status();if(cloudStatus.bytes!==0)throw Error('Cloud progress already exists; guest copy will not replace it');const raw=await readGuestCopy();if(raw===null)throw Error('No guest copy prepared. Open Guest mode and choose Prepare Account Copy in Settings.');const localRaw=Identity.exportInvestigator(localStorage,activeProfileId,backupCaseIds());cloudReview=await prepareGuestCopy({raw,published:PUBLISHED_CASES,localRaw,cloudStatus,info:id=>connected.info(id),authorize:row=>connected.authorize(row),installed:async id=>workspace.installed.has(id)&&await validateCachedCase(await workspace.library.getInstalled(id),connected.info(id)),install:async id=>{await workspace.install(id);libraryCards=workspace.snapshot()},preview:value=>connectedRecovery.previewMigration(value)});cloudKind='migration';cloudMessage='Review this guest copy. The original guest progress stays on this device.';break;}
case 'cloudMigration':{const raw=await chooseMigrationFile?.();if(raw==null)break;cloudReview=await connectedRecovery.previewMigration(raw);cloudKind='migration';cloudMessage='Confirm only if this is your investigator. Keep the original backup.';break;}
case 'cloudPreviewUpload':cloudReview=await connectedRecovery.previewUpload();cloudKind='upload';cloudMessage='Review before uploading.';break;
case 'cloudPreviewRestore':cloudReview=await connectedRecovery.previewRestore();cloudKind='restore';cloudMessage='Review before restoring.';break;
case 'cloudCancel':connectedRecovery.cancel();cloudReview=null;cloudMessage='Cancelled. No progress changed.';break;
case 'cloudCommit':{if(!cloudReview)throw Error('Review a backup first');const r=cloudReview;cloudReview=null;if(cloudKind==='migration'){if(!confirm('Copy this offline investigator to your currently signed-in account? Keep the original backup file.')){connectedRecovery.cancel();break}await connectedRecovery.migrate(r.token,{confirmMigration:true});await onConnectedRestore();return;}if(cloudKind==='restore'){if(typeof onConnectedRestore!=='function')throw Error('Account remount unavailable');if(!confirm('Replace current local progress with this reviewed cloud backup?')){connectedRecovery.cancel();break}await connectedRecovery.restore(r.token,{replaceLocal:true});await onConnectedRestore();return;}if(!confirm('Upload this reviewed local backup to your cloud account?')){connectedRecovery.cancel();break}cloudStatus=await connectedRecovery.upload(r.token,{replaceCloud:true});cloudMessage='Cloud backup saved and verified.';break;}
case 'cloudSafetyExport':{const raw=connectedRecovery.safetyBackup();if(!raw)throw Error('No previous restore recovery copy');await downloadInvestigatorJSON(raw,'detective-terminal-before-cloud-restore.json');cloudMessage='Previous local backup exported.';break;}
}}catch(e){cloudReview=null;connectedRecovery.cancel();cloudMessage=e?.message||String(e);if(cloudMessage.includes('recovery journal retained')&&typeof onConnectedRestore==='function'){try{await onConnectedRestore()}catch{}}}finally{cloudBusy=false;render();flushConnectionRefresh()}}
function settings(){return `<section class="panel">${title('Settings')}${showDiagnostics?'<h3>QA diagnostics</h3><p class="hint">Run isolated tests and copy or export the full redacted report.</p><button id="qaSettingsOpen" class="primary" data-action="openDiagnostics">Run Diagnostics</button>':''}<h3>Case file display</h3><p class="hint">These display preferences change how case dates and clock times appear, including in document text. Saved evidence and original case files are not altered.</p><div class="preferences-grid"><div><label for="dateFormat">Date format</label><select id="dateFormat">${DATE_CHOICES.map(([value,label])=>`<option value="${value}" ${displayPrefs.date===value?'selected':''}>${label}</option>`).join('')}</select></div><div><label for="timeFormat">Time format</label><select id="timeFormat">${TIME_CHOICES.map(([value,label])=>`<option value="${value}" ${displayPrefs.time===value?'selected':''}>${label}</option>`).join('')}</select></div></div><p class="date-preview">Example: <strong>${formatDateTime('2018-05-12T21:50')}</strong></p><label class="pref-toggle"><input type="checkbox" id="showGuidance" ${displayPrefs.helpOpen?'checked':''}> Expand instructional hints</label><label class="pref-toggle"><input type="checkbox" id="largeReadingText" ${displayPrefs.largeText?'checked':''}> Larger evidence and dossier text</label><label class="pref-toggle"><input type="checkbox" id="highContrastMode" ${displayPrefs.highContrast?'checked':''}> High contrast for text, borders and keyboard focus</label><p class="hint">Hints remain accessible if collapsed; this setting follows the active detective profile.</p><hr>
 ${guestMode&&stageGuestCopy?`<section aria-label="Guest account copy"><h3>Keep your guest progress when registering</h3><p class="hint">Prepare a private copy on this device, then return to the login screen and sign in with Google. In Settings, choose Copy Guest Progress from This Device. Your original guest stays unchanged.</p><button data-action="prepareGuestCopy">Prepare Account Copy</button>${discardGuestCopy?'<button data-action="discardGuestCopy">Discard Pending Copy</button>':''}</section><hr>`:''}<h3>Backup &amp; Restore</h3><p class="hint">${connectedRecovery?'Cloud backups are optional and require explicit confirmation.':'Everything stays on this device unless you download a private JSON backup.'} A saved image of your badge does not contain game progress.</p>
 <p class="mini" aria-live="polite"><strong>Local recovery check:</strong> ${esc(recoverySummary())}</p>
 <div class="backup-steps"><div><strong>1. Save my investigator</strong><p>Export your detective profile, badges and all available case progress to a private JSON file.</p><button class="primary" data-action="exportInvestigator">Download My Backup</button></div><div><strong>2. Restore a saved investigator</strong><p>Select a private investigator JSON backup. You'll see what it contains before anything is changed.</p><button data-action="importInvestigator" ${connected?'disabled':''}>${connected?(connectedRecovery?'Use Cloud Backup below':'Connected restore unavailable'):'Choose a Backup File'}</button></div></div>
 ${restorePanel()}${cloudPanel()}${autoPanel?renderAutoBackupPanel(autoPanel,!!(cloudBusy||connected?.offline)):""}<p class="hint">Individual case-only backups are still available using Export Save and Import Save in the investigation header. These affect only the currently opened case. Never clear browser storage without a verified separate backup.</p>
 <hr><h3>Investigators</h3><p>Current investigator: <strong>${esc(activeProfile().name)}</strong> · Case: ${esc(pack?.title||'No active case')}</p><div class="actions"><button data-action="navigate" data-id="profile">Manage Profiles</button><button data-action="navigate" data-id="casefiles">Choose Case</button>${onConnectedSwitch?'<button data-action="connectedSwitch">Switch Account</button>':''}${onConnectedSignOut?'<button data-action="connectedSignOut">Sign Out</button>':''}</div>
 <hr><h3>Appearance and accessibility</h3><p>Keyboard focus, accessible document labels and optional larger reading text are supported in this alpha. Full native screen-reader and device testing remain pending.</p></section>`;}

function selectCase(id){
  storeSelected=null;
  if(savePending)throw Error('Save or export your current progress before switching cases.');
  navigationRevision++;
  viewingPortraitId=viewingEvidenceId=null;
  reviewFromConclusion=false;
  pendingBoardPin=null;compareA='';compareB='';compareOpen=false;resetCaseFilters();
  const entry=getCase(id);
  activeCaseId=entry.pack.id;pack=entry.pack;truth=entry.truth;installedMedia=entry.media||{};
  markStarted();
  localStorage.setItem(ACTIVE_CASE_KEY,activeCaseId);key=caseKey();
  state=loadCaseState();pane=state.lastView||'overview';pickedRecord=state.lastRecordId;
  // "Open investigation" must not reopen the Case Files desktop itself.
  if(!['overview','archive','people','locations','timeline','board','notes','accuse','record'].includes(pane)){
    pane='overview';pickedRecord=null;
    state={...state,lastView:'overview',lastRecordId:null};
    if(!unreadableCase)persistCase();
  }
  resultMessage='';message='';errorMessage='';render();
}
function selectProfile(id){
  if(savePending)throw Error('Save or export your current progress before switching investigators.');
  navigationRevision++;
  viewingPortraitId=viewingEvidenceId=null;
  reviewFromConclusion=false;
  pendingBoardPin=null;compareA='';compareB='';compareOpen=false;resetCaseFilters();libraryFilter='all';collectionFilter='all';storeTab='free';storeSelected=null;
  if(!allProfiles().some(p=>p.id===id))throw Error('Unknown detective profile');
  activeProfileId=id;localStorage.setItem(ACTIVE_PROFILE_KEY,id);displayPrefs=loadDisplayPreferences(id);
  key=caseKey();state=loadCaseState();reconcileExistingAwards();pane='profile';pickedRecord=null;
  resultMessage='';message='';errorMessage='';render();
}

function nextStepCard(){
 const next=nextInvestigationStep(pack,state);
 return `<section class="investigation-next" aria-label="Suggested next step" data-next-kind="${esc(next.kind)}">
  <div class="investigation-next-info"><span class="next-step-kicker">OPTIONAL NEXT STEP</span><h3>${esc(next.label)}</h3><p>${esc(next.description)}</p>
  <span class="caption">${next.reviewed} of ${next.totalRecords} total archived documents reviewed · ${next.available} currently accessible${next.undiscovered?` · ${next.undiscovered} still undiscovered`:''} · Complete review is optional</span></div>
  <button class="primary" data-action="${esc(next.action)}" data-id="${esc(next.id)}">${esc(next.kind==='unread'?'Open Document':next.kind==='reference'?'Review Source':next.kind==='index'?'Search Evidence':next.kind==='conclude'?'Open Conclusion':'Open Profile')}</button>
 </section>`;
}
function overview(){return `<section class="panel">${title(pack.title)}<p>${esc(displayCaseText(archiveBriefing(pack)))}</p><div class="row"><span class="pill">About ${pack.estimatedMinutes} minutes</span><span class="pill">${available().length} accessible records</span><span class="pill">${pack.people.length} person dossiers</span><span class="pill">Offline solo case</span></div>${nextStepCard()}${guidance('How do I discover more files?','Read any original document, follow its <strong>Retrieve &amp; Open</strong> references, or search the index on the Evidence screen. There are no timers or mandatory chores. Everything saves automatically.')}</section><section class="panel"><h3>Investigation objectives</h3><p>${esc(displayCaseText(pack.objectives||'Review all available claims, distinguish strong evidence from speculation, and submit a complete reconstruction.'))}</p></section>`}
function archive(){
  const progress=archiveReviewProgress(pack,state);
  const results=filteredEvidence();
  return `<div class="archive-shell"><div class="archive-panes"><section class="panel">${title('Evidence Archive')}<p class="caption" aria-live="polite">${progress.reviewed} of ${progress.totalRecords} total archive documents reviewed · ${progress.available} currently accessible${progress.undiscovered?` · ${progress.undiscovered} still undiscovered`:''}. Additional records can be found through document references and the archive index; reviewing every document is optional.</p>${renderPendingReferences(pack,state)}
    <div class="toolbar"><input id="recordSearch" placeholder="Find a document..." value="${esc(query)}" aria-label="Search evidence"><details class="archive-advanced" ${recordType!=='all'||sortOrder!=='id'||folderFilter!=='all'?'open':''}><summary>Filters &amp; folders</summary><div class="archive-filter-fields"><select id="typeFilter" aria-label="Evidence type"><option value="all">All types</option>${E.ALL_TYPES.map(x=>`<option ${recordType===x?'selected':''} value="${x}">${x}</option>`).join('')}</select><select id="sortFilter" aria-label="Sort records">${[['id','Document ID'],['az','Name A–Z'],['za','Name Z–A']].map(([v,label])=>`<option value="${v}" ${sortOrder===v?'selected':''}>${label}</option>`).join('')}</select><select id="folderFilter" aria-label="Evidence folder"><option value="all">All folders</option><option value="unsorted" ${folderFilter==='unsorted'?'selected':''}>Unsorted</option>${state.folders.map(f=>`<option value="${esc(f.id)}" ${folderFilter===f.id?'selected':''}>${esc(f.name)}</option>`).join('')}</select></div></details></div>
    <div class="row" role="group" aria-label="Review status filter">${[['all','All accessible'],['unread','Unread'],['reviewed','Reviewed']].map(([id,label])=>`<button class="small ${reviewFilter===id?'active':''}" data-action="filterReview" data-id="${id}" aria-pressed="${reviewFilter===id}">${label}</button>`).join('')}<button class="small" data-action="clearEvidenceFilters">Clear filters</button></div>
    <div class="row"><button class="small ${bookmarkedOnly?'active':''}" data-action="bookmarkedOnly">${bookmarkedOnly?'✓ ':''}Bookmarked only (${state.bookmarks.length})</button><button class="small" data-action="newFolder">Create Folder</button>${state.folders.map(f=>`<span class="pill" style="border-left:4px solid ${/^#[0-9a-fA-F]{6}$/.test(f.color)?f.color:'#ddd'}">${esc(f.name)} <button class="small" data-action="renameFolder" data-id="${esc(f.id)}">Edit</button><button class="small" data-action="deleteFolder" data-id="${esc(f.id)}">×</button></span>`).join('')}</div><hr><p class="caption">${results.length} matching accessible documents · ${state.retrieved.length} additional records retrieved</p>
    <div class="archive-results">${results.map(r=>`<button class="record evidence-row" data-action="open" data-id="${esc(r.id)}" aria-label="Open ${esc(r.title)} — ${state.opened.includes(r.id)?'read':'unread'}"><span class="evidence-row-info"><span class="evidence-docket">${esc(r.id)} <span class="evidence-type">${esc(r.type)}</span> <span class="evidence-read-status">${state.opened.includes(r.id)?'READ':'NEW'}</span> ${state.bookmarks.includes(r.id)?'★ SAVED':''}</span><strong>${esc(r.title)}</strong><small class="evidence-date">${esc(formatDateTime(r.date))} <span aria-hidden="true">·</span> ${esc(r.source)}</small><span class="evidence-folder">${esc(state.folders.find(f=>f.id===state.filed[r.id])?.name||'Unsorted')}${r.access==='discoverable'?' · retrieved':''}</span></span>${renderArchiveCover(r)}</button>`).join('')||'<p class="archive-empty">No accessible record matches these filters.</p>'}</div>
    </section><section class="panel archive-index" aria-labelledby="archiveIndexTitle"><h3 id="archiveIndexTitle">Archived Records Index</h3><p class="hint">Search a word or subject you found in an actual document. This reveals additional archived records without guessing at the solution.</p><div class="row"><input id="indexSearch" value="${esc(indexQuery)}" placeholder="Search archival index (3+ characters)" style="flex:1;min-width:210px"><button data-action="indexSearch" class="primary">Find Records</button></div><div id="indexResults">${indexMatches()}</div></section></div></div>`;
}
function indexMatches(){if(indexQuery.length<3)return '';const matches=E.findIndexMatches(pack,state,indexQuery);return matches.length?matches.map(r=>`<div class="mini between"><div><b>${esc(r.title)}</b><div class="caption">${esc(r.id)} · referenced archival record</div></div><button data-action="retrieveIndex" data-id="${esc(r.id)}" class="small primary">Retrieve & Open</button></div>`).join(''):'<p class="hint">No additional archived records match this index term.</p>'}
function recordDetail(){const r=record(pickedRecord);if(!r||!E.isAvailable(pack,state,r.id))return archive();
  const sequence=filteredEvidence();
  const ids=(sequence.some(item=>item.id===r.id)?sequence:available()).map(item=>item.id);
  const photo=evidenceMedia(r,'evidence-art');
  return `<section class="panel record-detail-panel">${renderRecordToolbar(ids,r.id,reviewFromConclusion)}<div class="record-origin"><span class="pill">${r.access==='discoverable'?'Retrieved record':'Starting record'}</span></div>${r.type==='forensic'?'<p class="caption">FORENSIC ARCHIVE</p>':''}${renderEvidenceDocument(r,formatDateTime,displayCaseText)}${photo}<div class="actions">${renderActions([{action:'bookmark',id:r.id,label:state.bookmarks.includes(r.id)?'★ Remove bookmark':'☆ Bookmark'},{action:'pin',id:r.id,label:state.pins.includes(r.id)?'Unpin from board':'Pin to board'},{action:'compareRecord',id:r.id,label:'Compare with another source'},{action:'noteReference',id:r.id,label:'Add reference to notes'}])}<select id="fileTo" aria-label="Move record to folder" style="max-width:180px"><option value="unsorted">Unsorted</option>${state.folders.map(f=>`<option ${state.filed[r.id]===f.id?'selected':''} value="${esc(f.id)}">${esc(f.name)}</option>`).join('')}</select><button data-action="file">Move to Folder</button></div>
  <hr><h3>Related People & Places</h3><div class="row">${(r.personIds||[]).map(id=>`<button data-action="person" data-id="${esc(id)}" class="small">${esc(pack.people.find(p=>p.id===id)?.name)}</button>`).join('')}${(r.locationIds||[]).map(id=>`<button data-action="place" data-id="${esc(id)}" class="small">${esc(pack.locations.find(p=>p.id===id)?.name)}</button>`).join('')}</div>
  <hr><h3>Referenced Documents</h3>${(r.references||[]).map(id=>{const target=record(id);return `<div class="mini between"><div><b>${esc(target.title)}</b><div class="caption">${esc(target.id)}</div></div><button class="small ${E.isAvailable(pack,state,id)?'':'primary'}" data-action="${E.isAvailable(pack,state,id)?'open':'retrieveRef'}" data-id="${esc(id)}" data-source="${esc(r.id)}">${E.isAvailable(pack,state,id)?'Open':'Retrieve & Open'}</button></div>`}).join('')||'<p>No outbound references listed.</p>'}
  </section>`;
}
// Generic dossier photography UI. Case-specific media will be supplied separately.
let viewingPortraitId=null,viewingEvidenceId=null,viewerBinding=null;
const personPortrait=(person,size='full')=>{
  // Thumbnails use separately authored small files; the modal uses the full image.
  const media=size==='thumb'?(person.portraitThumb||person.portraitFull):(person.portraitFull||person.portraitThumb);
  // Only local, packaged assets: never load unknown external URLs from authored case data.
  if(typeof media==='string'&&/^\.\/assets\/[a-z0-9/_-]+\.(?:png|jpe?g|webp)$/i.test(media)){
    return installedMedia[media]||media;
  }
  const image=`<svg xmlns="http://www.w3.org/2000/svg" width="240" height="300" viewBox="0 0 240 300"><rect width="240" height="300" fill="#d5cdb8"/><rect x="12" y="12" width="216" height="276" fill="#e6deca" stroke="#b6a688" stroke-width="2"/><path d="M32 40h176" stroke="#89806c" stroke-width="2"/><circle cx="120" cy="112" r="42" fill="#897e6a"/><path d="M47 237c3-59 37-82 73-82s70 23 73 82Z" fill="#897e6a"/><path d="M32 256h176" stroke="#89806c"/><text x="120" y="275" font-size="12" font-family="monospace" text-anchor="middle" fill="#5d594e">PHOTO NOT ON FILE</text></svg>`;
  return 'data:image/svg+xml,'+encodeURIComponent(image);
};
const portraitViewer=person=>imageViewer({id:person.id,title:person.name,source:personPortrait(person),...portraitPresentation(person)});
function activeImageViewer(){if(!pack)return '';if(viewingPortraitId){const p=pack.people.find(p=>p.id===viewingPortraitId);return p?portraitViewer(p):''}if(viewingEvidenceId){const r=record(viewingEvidenceId);if(!r||!E.isAvailable(pack,state,r.id)||!state.opened.includes(r.id))return '';const source=installedMedia[r.evidenceImage];if(!/^data:image\/(?:webp|png|jpeg);base64,[a-z0-9+/]+={0,2}$/i.test(source||''))return '';return imageViewer({id:r.id,title:r.title,source,...archiveImagePresentation(r,formatDateTime),kind:'evidence'})}return ''}

let inspectPerson=null,inspectPlace=null;
function people(){return `<section class="panel">${title('Persons of Interest')}<p class="hint">Review statements and linked records to assess their reliability.</p><div class="case-person-grid">${pack.people.map(p=>renderPersonDossier(p,{escape:esc,portraitThumb:personPortrait(p,'thumb'),relatedRecords:E.relevantRecords(pack,state,'person',p.id),mark:state.personMarks[p.id],formatText:displayCaseText})).join('')}</div></section>`}
function locations(){return `<section class="panel">${title('Locations & Scenes')}<p class="hint">Compare each location with its associated records. A reported scene is not necessarily where the relevant event occurred.</p><div class="grid">${pack.locations.map(p=>`<div class="panel"><h3>${esc(p.name)}</h3><span class="pill">${esc(p.kind)}</span><p>${esc(displayCaseText(p.description))}</p><h3>Associated records</h3>${E.relevantRecords(pack,state,'location',p.id).map(r=>`<button class="small cardbtn" data-action="open" data-id="${esc(r.id)}">${esc(r.title)}</button>`).join('')}</div>`).join('')}</div></section>`}
function timeline(){const availableIds=new Set(available().map(r=>r.id));return `<section class="panel">${title('Case Timeline')}<p class="hint">Only events supported by currently available records are shown. Statements are distinguished from system logs.</p>${pack.timeline.filter(t=>availableIds.has(t.sourceId)).sort((a,b)=>a.at.localeCompare(b.at)).map(t=>`<div class="mini between"><div><div><span class="pill">${esc(t.kind)}</span> <b>${esc(formatDateTime(t.at))}</b></div><p>${esc(displayCaseText(t.label))}</p><div class="caption">Source: ${esc(t.sourceId)}</div></div><button class="small" data-action="open" data-id="${esc(t.sourceId)}">Record</button></div>`).join('')}<hr><h3>Evidence Cross-checks</h3><p class="hint">Comparisons appear once you have actually read both source records. They highlight questions to investigate, not a verdict. No extra tasks are required.</p>${E.availableCrossChecks(pack,state).map(c=>`<div class="mini"><div class="between"><b>${esc(c.label)}</b><span class="pill">${esc(c.kind)}</span></div><p>${esc(c.prompt)}</p><div class="actions">${c.recordIds.map(id=>`<button class="small" data-action="open" data-id="${esc(id)}">Review ${esc(id)}</button>`).join('')}<button class="small" data-action="compareCrossCheck" data-id="${esc(c.id)}">Compare records</button></div></div>`).join('')||'<p class="hint">Review related documents to uncover source-backed comparisons here.</p>'}<label>Your timeline observations</label><textarea id="timelineNotes" placeholder="Which times cannot both be correct?">${esc(state.timelineNotes)}</textarea><div class="hint">Autosaved as you type.</div></section>`}
function evidenceMedia(record,style='comparison-media'){
 const path=typeof record.evidenceImage==='string'&&/^\.\/assets\/[a-z0-9/_-]+\.(?:png|jpe?g|webp)$/i.test(record.evidenceImage)?record.evidenceImage:null;
 if(!path)return '';
 const source=installedMedia[path];
 if(typeof source!=='string'||!/^data:image\/(?:webp|png|jpeg);base64,[a-z0-9+/]+={0,2}$/i.test(source))return '<p class="archive-media-notice">Image attachment unavailable. The archived transcription remains readable.</p>';
 const presentation=archiveImagePresentation(record,formatDateTime);
 return `<figure class="${style}" data-media-kind="archive-attachment"><button type="button" class="dt-evidence-image-button" data-action="openEvidenceImage" data-id="${esc(record.id)}" aria-label="Enlarge evidence image"><img src="${esc(source)}" alt="${esc(presentation.alt)}" loading="lazy"><span>Inspect image · Zoom</span></button><figcaption>${esc(presentation.caption)}</figcaption></figure>`;
}
function evidenceCompare(){
 const opened=reviewedSources(pack,state);
 const option=(id)=>`<option value="${esc(id)}">${esc(record(id)?.id)} — ${esc(record(id)?.title)}</option>`;
 const show=compareOpen;
 let pair=null;if(show){try{pair=compareOpenedSources(pack,state,compareA,compareB)}catch(e){pair=null}}
 return `<details class="compare-disclosure" ${show?'open':''}>
 <summary>Compare two reviewed sources <span class="caption">Optional · ${opened.length} reviewed</span></summary>
 <p class="hint">Select two reviewed documents to compare their accounts side by side.</p><div class="actions"><button class="small" data-action="navigate" data-id="timeline">Timeline &amp; cross-checks</button></div>
 <div class="comparison-chooser"><label>First document<select id="compareA" aria-label="First reviewed document"><option value="">Choose a reviewed file</option>${opened.map(r=>`<option value="${esc(r.id)}" ${compareA===r.id?'selected':''}>${esc(r.id)} — ${esc(r.title)}</option>`).join('')}</select></label>
 <label>Second document<select id="compareB" aria-label="Second reviewed document"><option value="">Choose another reviewed file</option>${opened.map(r=>`<option value="${esc(r.id)}" ${compareB===r.id?'selected':''}>${esc(r.id)} — ${esc(r.title)}</option>`).join('')}</select></label>
 <button class="primary" data-action="showComparison" ${opened.length<2?'disabled':''}>View documents together</button></div>
 ${pair?`<div class="comparison-documents" aria-label="Side-by-side original evidence"><section class="comparison-column"><span class="comparison-tag">SOURCE A · ${esc(pair.first.id)}</span>${renderEvidenceDocument(pair.first,formatDateTime,displayCaseText)}${evidenceMedia(pair.first)}</section><section class="comparison-column"><span class="comparison-tag">SOURCE B · ${esc(pair.second.id)}</span>${renderEvidenceDocument(pair.second,formatDateTime,displayCaseText)}${evidenceMedia(pair.second)}</section></div>`:''}
 </details>`;
}
function board(){
 const pinned=state.pins.map(id=>record(id)).filter(Boolean);
 const threads=safeBoardThreads(pack,state);
 const nodes=pinned.map(r=>`<article class="boardcard" data-board-node="${esc(r.id)}"><span class="board-pin" aria-hidden="true">●</span>
 <strong>${esc(r.title)}</strong><span class="boardcard-ref">${esc(r.id)} · ${esc(r.type)}</span>
 <div class="boardcard-actions"><button class="small ${pendingBoardPin===r.id?'active':''}" data-action="boardPick" data-id="${esc(r.id)}" aria-pressed="${pendingBoardPin===r.id}">${pendingBoardPin===r.id?'✓ Selected':pendingBoardPin?'Link here':'Connect'}</button><button class="small" data-action="open" data-id="${esc(r.id)}">Read</button><button class="small danger" data-action="pin" data-id="${esc(r.id)}" aria-label="Unpin ${esc(r.title)}">×</button></div></article>`).join('');
 return `<section class="panel">${title('Evidence Board')}
 <p class="hint">This board holds your theories. A colored thread doesn't establish that a theory is true. Everything stays on this device.</p>
 <div class="board-toolbar"><span class="pill">${pinned.length} pinned · ${threads.length} threads</span><label for="boardThreadColor">Thread color<select id="boardThreadColor"><option value="red" ${boardColor==='red'?'selected':''}>Red</option><option value="blue" ${boardColor==='blue'?'selected':''}>Blue</option><option value="green" ${boardColor==='green'?'selected':''}>Green</option></select></label>${pendingBoardPin?`<button class="small" data-action="boardCancel">Cancel connection</button>`:''}</div>
 <p class="board-instruction" role="status">${pendingBoardPin?`Selected ${esc(record(pendingBoardPin)?.title||'record')}. Select Connect on a second card to draw a ${esc(boardColor)} thread.`:'Pin a document from Evidence, then select Connect on any two pinned cards.'}</p>
 <div class="evidence-pinboard" id="boardStage" aria-label="Visual investigation pinboard"><svg class="board-wires" aria-hidden="true" focusable="false"></svg>${nodes||'<p class="board-empty">Nothing pinned yet. Open a document and choose Pin to board.</p>'}</div>
 ${threads.length?`<section class="board-thread-list" aria-label="Saved evidence connections"><h3>My connections</h3>${threads.map((t,i)=>`<div class="board-thread-row"><span class="thread-dot thread-${esc(t.color)}" aria-hidden="true"></span><span>${esc(record(t.a)?.title)} ↔ ${esc(record(t.b)?.title)} <small>(${esc(t.color)} thread)</small></span><button class="small" data-action="removeThread" data-id="${esc(t.a)}" data-other="${esc(t.b)}" data-color="${esc(t.color)}" aria-label="Remove ${esc(t.color)} thread between ${esc(record(t.a)?.title)} and ${esc(record(t.b)?.title)}">Remove</button></div>`).join('')}</section>`:''}
 ${evidenceCompare()}</section>`;
}
function drawBoardWires(){
 if(pane!=='board')return;
 const stage=document.getElementById('boardStage'),svg=stage?.querySelector('svg.board-wires');if(!svg)return;
 const threads=safeBoardThreads(pack,state),surface=svg.getBoundingClientRect();
 // SVG covers the board's content box, not its seven-pixel border.
 // Measuring the actual pin element avoids card-center lines and stays correct
 // after any responsive grid reflow, browser zoom or font-size change.
 svg.setAttribute('viewBox',`0 0 ${Math.max(1,surface.width)} ${Math.max(1,surface.height)}`);
 svg.replaceChildren();
 const nodeMap=new Map([...stage.querySelectorAll('[data-board-node]')].map(n=>[n.dataset.boardNode,n]));
 const points=new Map();
 function pinPoint(id){
  if(points.has(id))return points.get(id);
  const node=nodeMap.get(id),pin=node?.querySelector('.board-pin');if(!pin)return null;
  const r=pin.getBoundingClientRect();
  const point={x:r.left+r.width/2-surface.left,y:r.top+r.height/2-surface.top};
  if(!Number.isFinite(point.x)||!Number.isFinite(point.y))return null;
  points.set(id,point);return point;
 }
 const svgEl=(tag,attrs)=>{
  const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [key,value] of Object.entries(attrs))el.setAttribute(key,String(value));
  return el;
 };
 for(const thread of threads){
  const a=pinPoint(thread.a),b=pinPoint(thread.b);if(!a||!b)continue;
  const coords={x1:a.x,y1:a.y,x2:b.x,y2:b.y,'stroke-linecap':'round'};
  // Dark edge gives the thread a physical shadow on top of light papers.
  svg.append(svgEl('line',{...coords,stroke:'#251b18','stroke-width':6,opacity:.78}));
  svg.append(svgEl('line',{...coords,stroke:THREAD_COLORS[thread.color],'stroke-width':3.6,opacity:.98}));
 }
 // Render pushpin heads last so every thread visibly meets the pin, rather
 // than seeming to run under it. The SVG is non-interactive: buttons still work.
 for(const {x,y} of points.values()){
  svg.append(svgEl('circle',{cx:x,cy:y,r:7.8,fill:'#583629',stroke:'#d7a580','stroke-width':1.1}));
  svg.append(svgEl('circle',{cx:x,cy:y,r:6.5,fill:'#cf7861'}));
  svg.append(svgEl('circle',{cx:x-2,cy:y-2,r:2,fill:'#f6c5ae',opacity:.85}));
 }
}

function noteLinkMarkup(){const links=referencedNotes(pack,state);return links.length?`<div class="actions">${renderActions(links.map(r=>({action:'openNoteReference',id:r.id,label:r.id+' — '+r.title})))}</div>`:'<p class="hint">No reviewed record references in your notes yet.</p>'}
function notes(){return `<section class="panel">${title('Investigator Notes')}<p class="hint">Private, editable, automatically saved. Use your own words; notes are not scored for correctness.</p><textarea id="notes" placeholder="Observations, contradictions, theories, further records to examine...">${esc(state.notes)}</textarea><section aria-label="Linked reviewed records"><h3>Linked records</h3><p class="hint">Use Add reference to notes while reading a record, or type its ID in brackets. Only records you have reviewed become links.</p><div id="noteRecordLinks">${noteLinkMarkup()}</div></section><p class="hint">Autosaves each change locally. Manual JSON export is available in the header.</p></section>`}
function accuse(){
 const v=conclusionReview(pack,state,truth);
 const proofEarned=(profileRecord().earnedEvidenceChallenges??[]).includes(pack.id);
 const closure=v.accepted?`<section class="closure-review" aria-label="Accepted reconstruction"><span class="dossier-kicker">CASE CLOSED · RECONSTRUCTION ACCEPTED</span><h3>Investigation complete</h3><p>${esc(displayCaseText(v.reconstruction))}</p><details><summary>Review accepted deductions</summary><dl class="accepted-deductions">${v.choices.map(q=>`<dt>${esc(q.label)}</dt><dd>${esc(q.answer)}</dd>`).join('')}</dl></details><div class="actions"><button class="primary" data-action="navigate" data-id="casefiles">Continue to Case Files</button><button data-action="navigate" data-id="profile">View Investigator Profile</button></div></section>`:'';
 const form=v.accepted?'':`<p>Choose your deductions. <strong>Correct answers close the case</strong>—evidence citations are never required. An incorrect submission will not reveal which selections were wrong.</p>${v.needsReview?'<p class="note">This case was previously marked closed, but its saved deductions do not form the accepted reconstruction. Review your selections to restore the conclusion. Earned rewards are retained.</p>':''}<p class="caption" aria-live="polite">${v.answered} of ${v.total} deductions selected · Selection count, not correctness</p><progress class="deduction-progress" value="${v.answered}" max="${v.total}" aria-label="Deductions selected"></progress>${pack.questions.map(q=>`<fieldset><legend>${esc(q.label)}</legend><select class="answer" data-question="${esc(q.id)}"><option value="">Choose your deduction...</option>${q.options.map(o=>`<option ${state.answers[q.id]===o.id?'selected':''} value="${esc(o.id)}">${esc(o.label)}</option>`).join('')}</select></fieldset>`).join('')}<div class="actions"><button class="primary" data-action="submit" ${v.answered!==v.total?'disabled':''}>Submit Case Conclusion</button></div>`;
 return `<section class="panel">${title('Case Conclusion')}${closure}${form}${resultMessage?`<div class="note ${v.accepted?'success':''}" role="status">${esc(resultMessage)}</div>`:''}</section>
 <section class="panel"><h3>Optional Evidence Specialist Challenge ${proofEarned?'<span class="pill">Earned</span>':''}</h3><p class="hint">Cite at least <strong>${v.minimum}</strong> reviewed documents that collectively support each deduction. You can prepare citations now, or finish this optional challenge after closing the case. It never blocks the main conclusion.</p><p class="caption" aria-live="polite">Reviewed records selected: ${v.selected} / ${v.minimum} minimum · This count does not measure proof correctness.</p>
 <details class="challenge-citations" ${v.selected||v.accepted?'open':''}><summary>Choose supporting documents (${v.citations.length} reviewed)</summary>${v.citations.length?`<div class="grid">${v.citations.map(r=>`<div class="mini citation-choice"><label><input type="checkbox" data-cite="${esc(r.id)}" ${r.selected?'checked':''}><span>${esc(r.title)} <span class="caption">${esc(r.id)}</span></span></label><button class="small" data-action="reviewCitation" data-id="${esc(r.id)}" aria-label="Review ${esc(r.title)}">Review document</button></div>`).join('')}</div>`:'<p class="hint">Review evidence before adding citations.</p>'}</details>
 <div class="actions"><button data-action="navigate" data-id="archive">Review Evidence Archive</button>${v.accepted&&!proofEarned?`<button class="primary" data-action="submit" ${v.selected<v.minimum?'disabled':''}>Claim Evidence Specialist</button>`:''}</div>${proofEarned?'<p class="success">Evidence Specialist is in your permanent collection.</p>':''}</section>${v.accepted&&pack.endingNote?`<section class="panel case-epilogue" role="note"><span class="dossier-kicker">CASE CLOSED · PERSONAL MESSAGE</span><h3>For the Detective Who Solved It</h3><p>${esc(pack.endingNote)}</p></section>`:''}`;
}
function render(){if(uiClosed)return;
  viewerBinding?.dispose();viewerBinding=null;
  if(!pack&&!['desktop','casefiles','dispatch','profile','settings'].includes(pane))pane='casefiles';
  document.body.classList.toggle('gallery-theme',profileRecord().equippedThemeId==='theme_bellwether_gallery');
  document.body.classList.toggle('large-reading',displayPrefs.largeText);
  document.body.classList.toggle('high-contrast',displayPrefs.highContrast);
  nav();const layout=document.getElementById('workstationLayout');if(layout)layout.className=pane==='desktop'?'layout is-desktop':'layout';const chrome=document.getElementById('topBar');if(chrome)chrome.hidden=pane==='desktop';
  const blocked=unreadableCase&&!['desktop','casefiles','dispatch','profile','settings'].includes(pane);
  const saveNotice=savePending?localSaveNotice():'';
  const indicator=document.getElementById('saveIndicator');if(indicator&&unreadableCase){indicator.textContent='Existing save unreadable';indicator.dataset.saveStatus='error'}else if(indicator&&savePending){indicator.textContent='NOT SAVED — use Export Save';indicator.dataset.saveStatus='error'}
  root.innerHTML=`${saveNotice}${message?`<div class="toast" role="status">${esc(message)}</div>`:''}${errorMessage?`<div class="note error" role="alert">${esc(errorMessage)}</div>`:''}${blocked?'<section class="panel"><h2>Investigation recovery needed</h2><p>The existing save and recovery copies could not be read. They have not been erased. Return to Case Files or open Settings to export an investigator backup before restoring a known-good file.</p><button data-action="navigate" data-id="casefiles">Return to Case Files</button><button data-action="navigate" data-id="settings">Settings</button></section>':pickedRecord&&pane==='record'?recordDetail():({desktop,overview,archive,people,locations,timeline,board,notes,accuse,casefiles,dispatch,profile,settings})[pane]?.()||overview()}${activeImageViewer()}`;
  const overlay=root.querySelector('.dt-image-overlay');document.body.classList.toggle('dt-image-open',!!overlay);
  if(overlay&&document.defaultView){for(const child of root.children)if(child!==overlay)child.inert=true;viewerBinding=bindImageViewer(overlay);}
  const desktopLogo=root.querySelector('.desktop-logo');
  if(desktopLogo){
    const existingLogo=document.querySelector('.brand-icon');
    if(existingLogo?.src) desktopLogo.src=existingLogo.src;
  }
  drawBoardWires();}
const go=(view)=>{navigationRevision++;storeSelected=null;reviewFromConclusion=false;if(!pack&&!['desktop','casefiles','dispatch','profile','settings'].includes(view)){pane='casefiles';render();return}viewingPortraitId=viewingEvidenceId=null;if(view!=='board')pendingBoardPin=null;pane=view;pickedRecord=null;if(view==='desktop'||view==='casefiles'||view==='profile'||view==='settings'||view==='dispatch'){render();return}if(unreadableCase){render();return}state={...state,lastView:view};change(state)};
function perform(action,id,el){if(uiClosed||diagnosticsActive)return;try{
 if(cloudBusy)throw Error('Finish cloud backup operation first.');
 if(savePending&&action!=='retryLocalSave')throw Error('Current progress is not saved. Retry Save or use Export Save before continuing.');
 if(unreadableCase&&!['navigate','startCase','resumeCase','reviewCase','switchProfile','createProfile','exportInvestigator','importInvestigator','cancelInvestigatorRestore','backupBeforeRestore','confirmInvestigatorRestore','filterCollection','filterLibrary','storeTab','storeOpen','storeBack','reloadLibrary','openDiagnostics'].includes(action))throw Error('Existing investigation save is unreadable; original data preserved.');
 switch(action){
 case'retryLocalSave':persistCase();showToast('Progress saved locally.');render();break;
 case'navigate':go(id);break;
 case'autoReview':case'autoConfirm':case'autoCancel':case'autoStart':case'autoPause':case'autoNow':if(!cloudBusy&&autoPanel&&!autoPanel.busy){cloudReview=null;cloudStatus=null;void autoPanel.run(action)}break;
 case'cloudGuestMigration':case'cloudMigration':case'cloudAutoEnable':case'cloudStatus':case'cloudConsent':case'cloudPreviewUpload':case'cloudPreviewRestore':case'cloudCommit':case'cloudCancel':case'cloudSafetyExport':void cloudAction(action);break;
 case'connectedSwitch':if(!cloudBusy&&!autoPanel?.busy&&!automaticSync?.status.busy)void Promise.resolve().then(()=>onConnectedSwitch?.()).catch(fail);break;
 case'connectedSignOut':if(!cloudBusy&&!autoPanel?.busy&&!automaticSync?.status.busy&&confirm('Sign out? Local saves are kept. Offline access will require signing in again.'))void Promise.resolve().then(()=>onConnectedSignOut?.()).catch(fail);break;
 case'openDiagnostics':if(!isolated)document.getElementById('qaOpen')?.click();break;
 case'storeTab':if(pane==='casefiles'&&['free','premium','mine'].includes(id)){navigationRevision++;storeTab=id;storeSelected=null;render()}break;
 case'storeOpen':if(pane==='casefiles'&&libraryCards.some(c=>c.id===id)){navigationRevision++;storeSelected=id;render();root.querySelector('.store-detail-head button')?.focus()}break;
 case'storeBack':if(pane==='casefiles'){const previous=storeSelected;navigationRevision++;storeSelected=null;render();Array.from(root.querySelectorAll('[data-action="storeOpen"]')).find(n=>n.dataset.id===previous)?.focus()}break;
 case'installBeginCase':if(pane==='casefiles'&&storeSelected===id)void installFromCatalog(id,true);break;
 case'filterCollection':if(['all','classic','seasonal','supernatural'].includes(id)){collectionFilter=id;render()}break;
 case'filterLibrary':if(['all','installed','downloadable','earned'].includes(id)){libraryFilter=id;render()}break;
 case'filterReview':if(['all','unread','reviewed'].includes(id)){reviewFilter=id;render()}break;
 case'clearEvidenceFilters':resetCaseFilters();render();break;
 case'equipCollectible':{const slot=el.dataset.slot,p=profileRecord(),field=slot==='border'?'equippedBorderId':'equippedThemeId';Identity.equipCosmetic(localStorage,activeProfileId,slot,p[field]===id?null:id);showToast('Investigator appearance saved.');render();break;}
 case'startCase':selectCase(id);break;
 case'importCase':if(connected)break;document.getElementById('importCaseFile').click();break;
 case'reloadLibrary':if(!libraryBusy)void syncLibrary();break;
 case'installCase':void installFromCatalog(id);break;
 case'sandboxCheckout':void runSandboxStore(id);break;
 case'sandboxRestore':void runSandboxStore(null);break;
 case'quickStartCase':{if(libraryBusy||pane!=='casefiles')break;const first=recommendFirstCase(libraryCards,{hasStarted:hasStartedCase,earned:profileRecord().solvedCaseIds});if(first?.id!==id)break;if(first.installed)selectCase(id);else void installFromCatalog(id,true);break;}
 case'removeCase':if(confirm('Remove this downloaded case? Your notes, evidence, achievements and investigator saves will NOT be erased.'))void removeInstalledCase(id);break;
 case'resumeCase':
 case'reviewCase':if(id&&id!==activeCaseId)selectCase(id);resumeInvestigation();break;
 case'switchProfile':if(!connected)selectProfile(id);break;
 case'createProfile':{
   if(connected)throw Error('Use account login to change investigator');
   const name=prompt('Choose your investigator display name:');
   if(name===null)return;
   const p=Identity.createProfile(localStorage,name);
   selectProfile(p.slotId);showToast('New detective identity created.');render();
   break;
 }
 case'choosePersonalPortrait':{if(!choosePortrait||portraitBusy)break;const slot=activeProfileId;portraitBusy=true;void (async()=>{try{const photo=await choosePortrait();if(photo===null||uiClosed)return;if(activeProfileId!==slot||!Identity.validPortraitURI(photo))throw Error('Investigator or picture changed before saving');Identity.updateProfile(localStorage,slot,{portraitDataUrl:photo,avatarId:'portrait'});showToast('Personal photo added to this investigator.')}catch(e){if(!uiClosed)fail(e)}finally{portraitBusy=false;if(!uiClosed)render()}})();render();break;}
 case'removePersonalPortrait':{
   const current=profileRecord();
   if(current.portraitDataUrl){Identity.updateProfile(localStorage,activeProfileId,{portraitDataUrl:null,avatarId:'silhouette'});showToast('Personal portrait removed from this investigator.');render()}
   break;
 }
 case'savePublicCard':{
   // Opt-in shareable PNG generated only from explicitly public-safe fields.
   const current=profileRecord();
   const svg=renderPublicInvestigatorCard(current,{displayTitle:titleFor(current.equippedTitleId)});
   const blob=new Blob([svg],{type:'image/svg+xml;charset=utf-8'});
   const url=URL.createObjectURL(blob);
   const img=new Image();
   img.onload=()=>{try{
     const canvas=document.createElement('canvas');canvas.width=1200;canvas.height=675;
     const context=canvas.getContext('2d');if(!context)throw Error('Image export canvas unavailable');
     context.drawImage(img,0,0,1200,675);
     canvas.toBlob(async png=>{
       if(!png){fail(Error('Could not render the investigator image'));URL.revokeObjectURL(url);return}
       try { await saveNativeBlob(png,'detective-terminal-investigator-card.png'); showToast('Shareable investigator ID image saved.'); } catch(e){fail(e)} finally { URL.revokeObjectURL(url); }
     },'image/png');
   }catch(e){URL.revokeObjectURL(url);fail(e)}};
   img.onerror=()=>{URL.revokeObjectURL(url);fail(Error('Could not create the investigator image'))};
   img.src=url;
   break;
 }
 case'prepareGuestCopy':case'discardGuestCopy':{if(!guestMode||!stageGuestCopy||cloudBusy)break;const discard=action==='discardGuestCopy';if(discard&&!discardGuestCopy)break;if(!confirm(discard?'Discard only the pending account copy? Your guest progress stays saved.':'Prepare a private copy of this investigator, including any personal portrait, for an account you choose on this device? Nothing is uploaded.'))break;cloudBusy=true;render();void Promise.resolve().then(()=>discard?discardGuestCopy():stageGuestCopy(Identity.exportInvestigator(localStorage,activeProfileId,backupCaseIds()))).then(()=>{showToast(discard?'Pending copy discarded. Guest progress retained.':'Guest copy prepared. Return to login, sign in, and copy from Settings.')}).catch(fail).finally(()=>{cloudBusy=false;if(!uiClosed)render()});break;}
 case'exportInvestigator':{
   const raw=Identity.exportInvestigator(localStorage,activeProfileId,backupCaseIds());
   void downloadInvestigatorJSON(raw,'detective-terminal-investigator-backup.json').then(()=>{showToast('Private investigator backup saved. Keep the JSON file safe.');render()}).catch(fail);break;
 }
 case'importInvestigator':if(connected)throw Error('Connected restore is not available in this QA mode');if(guestMode&&chooseLocalJson){void chooseLocalJson().then(raw=>{if(raw!==null&&!uiClosed)reviewLocalInvestigator(raw)}).catch(e=>{if(!uiClosed){pendingRestore=null;restoreBackupRaw='';restoreSafetyExported=false;fail(e)}})}else document.getElementById('importInvestigatorFile').click();break;
 case'cancelInvestigatorRestore':pendingRestore=null;restoreBackupRaw='';restoreSafetyExported=false;showToast('Restore cancelled. No saved data changed.');render();break;
 case'backupBeforeRestore':{
   if(!pendingRestore||pendingRestore.action!=='replace'||!pendingRestore.matchingSlot)throw Error('No existing investigator to protect.');
   const original=Identity.exportInvestigator(localStorage,pendingRestore.matchingSlot,backupCaseIds());
   const reviewedRestore=pendingRestore,reviewedRaw=restoreBackupRaw;restoreSafetyExported=false;render();
   void downloadInvestigatorJSON(original,'detective-terminal-before-restore.json').then(()=>{if(pendingRestore===reviewedRestore&&restoreBackupRaw===reviewedRaw&&backupContentsMatch(Identity.exportInvestigator(localStorage,reviewedRestore.matchingSlot,backupCaseIds()),original)){restoreSafetyExported=true;render()}else{fail(Error('Progress or restore selection changed. Export a new backup before restoring.'))}}).catch(fail);break;
 }
 case'confirmInvestigatorRestore':{
   if(connected)throw Error('Connected restore is not available in this QA mode');
   if(!pendingRestore||!restoreBackupRaw)throw Error('Choose a backup file first.');
   if(pendingRestore.action==='replace'&&(!restoreSafetyExported||!document.getElementById('restoreAcknowledgement')?.checked))throw Error('Before replacing, download your current backup and confirm it is saved.');
   const latest=reviewInvestigatorBackup(restoreBackupRaw,backupCaseIds(),allProfiles(),verifyBackupCase);
   if(latest.action!==pendingRestore.action||latest.matchingSlot!==pendingRestore.matchingSlot)throw Error('Investigator list changed. Select the backup again.');
   const restored=Identity.restoreInvestigator(localStorage,restoreBackupRaw,backupCaseIds(),{replace:latest.action==='replace',verifyCase:verifyBackupCase});
   pendingRestore=null;restoreBackupRaw='';restoreSafetyExported=false;
   selectProfile(restored.slotId);showToast(restored.replaced?'Investigator restored from your backup.':'Investigator added from your backup.');render();break;
 }
 case'openPortrait':if(pack.people.some(p=>p.id===id)){viewingEvidenceId=null;viewingPortraitId=id;render();document.getElementById('closePortrait')?.focus()}break;
 case'openEvidenceImage':if(pack&&E.isAvailable(pack,state,id)&&state.opened.includes(id)&&installedMedia[record(id)?.evidenceImage]){viewingPortraitId=null;viewingEvidenceId=id;render();document.getElementById('closePortrait')?.focus()}break;
 case'closePortrait':{const returnId=viewingPortraitId,evidenceId=viewingEvidenceId;viewingPortraitId=viewingEvidenceId=null;render();if(returnId)document.getElementById('openPortrait-'+returnId)?.focus();else if(evidenceId)[...root.querySelectorAll('[data-action=openEvidenceImage]')].find(x=>x.dataset.id===evidenceId)?.focus();break}
 case'reviewCitation':if(!state.opened.includes(id))throw Error('Read this document before citing it.');reviewFromConclusion=true;state=E.openRecord(pack,state,id);pickedRecord=id;pane='record';change(state);scrollRecordToStart(root);break;
 case'returnConclusion':go('accuse');break;
 case'noteReference':{const notes=appendNoteReference(pack,state,id);if(notes===state.notes){showToast('Reference already in your notes.');render();break}change({...state,notes},'Reference added to your notes.');break}
 case'openNoteReference':if(!referencedNotes(pack,state).some(r=>r.id===id))break;reviewFromConclusion=false;state=E.openRecord(pack,state,id);pickedRecord=id;pane='record';change(state);scrollRecordToStart(root);break;
 case'reviewLead':if(!pendingReferenceSources(pack,state).some(r=>r.id===id))break;
 case'open':state=E.openRecord(pack,state,id);pickedRecord=id;pane='record';change(state);scrollRecordToStart(root);break;
 case'recordPrevious':
 case'recordNext':if(id){state=E.openRecord(pack,state,id);pickedRecord=id;pane='record';change(state);scrollRecordToStart(root)}break;
 case'closeRecord':reviewFromConclusion=false;pane='archive';pickedRecord=null;state={...state,lastView:'archive'};change(state);break;
 case'bookmark':change(E.toggleBookmark(pack,state,id));break;
 case'pin':change(E.togglePin(pack,state,id));break;
 case'file':change(E.fileRecord(pack,state,pickedRecord,document.getElementById('fileTo').value),'Record filed.');break;
 case'newFolder':{const name=prompt('New folder name:');if(name===null)return;const description=prompt('Optional description:')||'';const color=prompt('Color (hex, e.g. #DAB26D):','#DAB26D')||'#DAB26D';change(E.createFolder(state,name,/^#[0-9a-fA-F]{6}$/.test(color)?color:'#DAB26D',description),'Folder created.');break}
 case'renameFolder':{const f=state.folders.find(f=>f.id===id);const name=prompt('Folder name:',f.name);if(name===null)return;const description=prompt('Folder description:',f.description)||'';change(E.editFolder(state,id,{name,description}),'Folder updated.');break}
 case'deleteFolder':if(confirm('Delete the folder and return all its documents to Unsorted? No evidence will be deleted.'))change(E.deleteFolder(state,id),'Folder removed; records preserved.');break;
 case'retrieveRef':state=E.retrieve(pack,state,id,{kind:'reference',sourceId:el.dataset.source});state=E.openRecord(pack,state,id);pickedRecord=id;pane='record';change(state,'Additional archived record retrieved.');scrollRecordToStart(root);break;
 case'retrieveIndex':state=E.retrieve(pack,state,id,{kind:'index',query:indexQuery});state=E.openRecord(pack,state,id);pickedRecord=id;pane='record';change(state,'Archived record retrieved.');scrollRecordToStart(root);break;
 case'indexSearch':indexQuery=document.getElementById('indexSearch').value.trim();render();break;
 case'bookmarkedOnly':bookmarkedOnly=!bookmarkedOnly;render();break;
 case'boardPick':{if(!state.pins.includes(id))throw Error('Pin this record first');if(!pendingBoardPin){pendingBoardPin=id;render();break}if(pendingBoardPin===id){pendingBoardPin=null;render();break}const previous=pendingBoardPin;pendingBoardPin=null;change(E.linkPinned(state,previous,id,boardColor),'Thread connected.');break}
 case'boardCancel':pendingBoardPin=null;render();break;
 case'removeThread':{const color=el.dataset.color,other=el.dataset.other;if(!Object.hasOwn(THREAD_COLORS,color))throw Error('Unknown thread color');change(E.unlinkPinned(state,id,other,color),'Thread removed.');break}
 case'showComparison':{compareA=document.getElementById('compareA').value;compareB=document.getElementById('compareB').value;compareOpenedSources(pack,state,compareA,compareB);compareOpen=true;render();break}
 case'compareCrossCheck':{const pair=compareReviewedCrossCheck(pack,state,id);compareA=pair.first.id;compareB=pair.second.id;compareOpen=true;go('board');const target=root.querySelector('.compare-disclosure > summary');target?.focus();target?.scrollIntoView?.({block:'start'});break}
 case'compareRecord':{if(!state.opened.includes(id))throw Error('Read this document first.');compareA=id;compareB='';compareOpen=true;go('board');break}
 case'submit':{
  const review=conclusionReview(pack,state,truth);
  if(review.accepted){
   // An accepted verdict stays locked. The optional challenge is a separate
   // idempotent award operation, not another main-case submission.
   const award=Identity.grantAcceptedCase(localStorage,activeProfileId,pack,truth,state,E.evaluateVerdict,globalThis.crypto,getCase(pack.id).achievement);
   if(review.selected<review.minimum){resultMessage='Choose enough reviewed documents for the optional challenge.';render();break}
   if(!E.evaluateEvidenceChallenge(pack,state,truth)){resultMessage='The selected documents do not yet support the complete reconstruction. Review your evidence; the case remains closed.';render();break}
   const proof=Identity.grantEvidenceChallenge(localStorage,activeProfileId,pack,truth,state,E.evaluateEvidenceChallenge,globalThis.crypto);
   resultMessage=proof.awarded?'Evidence Specialist challenge achievement earned!':'Evidence Specialist is already recorded in your collection.';
   showToast(resultMessage);render();break;
  }
  const out=E.evaluateVerdict(pack,state,truth);
  resultMessage=out.solved?'Reconstruction accepted.':out.message;
  state=out.state;persistCase();
  if(out.solved){
   const achievement=Identity.grantAcceptedCase(localStorage,activeProfileId,pack,truth,state,E.evaluateVerdict,globalThis.crypto,getCase(pack.id).achievement);
   if(achievement.awarded)resultMessage += ' Case-closed achievement and collectible awarded.';
   if(out.evidenceChallenge){const proof=Identity.grantEvidenceChallenge(localStorage,activeProfileId,pack,truth,state,E.evaluateEvidenceChallenge,globalThis.crypto);if(proof.awarded)resultMessage += ' Evidence Specialist challenge achievement earned!';}
   showToast('Case closed.');
  }else showToast('Reconstruction reviewed.');
  render();break}

 case'reset':reviewFromConclusion=false;if(confirm('Reset this investigation? This clears the current case notes and progress on this device. Export a backup first if you need it.')){const reset=E.initialState(pack);SaveStore.resetCaseSnapshots(localStorage,key,E.exportSave(reset));state=reset;pickedRecord=null;pane='overview';resultMessage='';unreadableCase=false;savePending=false;change(state,'Investigation reset.')}break;
 case'person':go('people');break;case'place':go('locations');break;
 }
 }catch(e){fail(e)}}
document.addEventListener('submit',event=>{
 if(event.target?.id!=='investigatorProfileForm')return;
 event.preventDefault();
 try{
   const displayName=document.getElementById('investigatorDisplayName').value;
   const avatarId=document.querySelector('input[name="investigatorAvatar"]:checked')?.value||'silhouette';
   const titleId=document.querySelector('input[name="investigatorTitle"]:checked')?.value||Identity.DEFAULT_TITLE_ID;
   Identity.updateProfile(localStorage,activeProfileId,{displayName,avatarId});
   Identity.equipTitle(localStorage,activeProfileId,titleId);
   showToast('Investigator badge and earned title saved.');render();
 }catch(e){fail(e)}
});
function backupContentsMatch(a,b){const x=JSON.parse(a),y=JSON.parse(b);delete x.exportedAt;delete y.exportedAt;return JSON.stringify(x)===JSON.stringify(y)}
function downloadInvestigatorJSON(raw,filename){
 return saveNativeBlob(new Blob([raw],{type:'application/json'}),filename);
}
function reviewLocalInvestigator(raw){
  const review=reviewInvestigatorBackup(raw,backupCaseIds(),allProfiles(),verifyBackupCase);
  pendingRestore=review;restoreBackupRaw=raw;restoreSafetyExported=false;pane='settings';showToast('Backup inspected. Review its details before restoring.');render();
  const previewHeading=document.querySelector('.restore-review h3');if(previewHeading){previewHeading.tabIndex=-1;previewHeading.focus({preventScroll:true})}
}
document.getElementById('importInvestigatorFile')?.addEventListener('change',async event=>{
 const file=event.target.files?.[0];if(!file)return;
 try{
  if(connected)throw Error('Connected restore unavailable');
  if(file.size>5_000_000)throw Error('Choose an investigator JSON backup smaller than 5 MB.');
  const raw=await file.text();
  reviewLocalInvestigator(raw);
 }catch(e){pendingRestore=null;restoreBackupRaw='';restoreSafetyExported=false;fail(e)}finally{event.target.value=''}
});

document.addEventListener('click',event=>{
 const el=event.target.closest('[data-action]');if(!el)return;
 const action=el.dataset.action,id=el.dataset.id,oldPane=pane;
 const returnRecord=action==='closeRecord'&&oldPane==='record'?pickedRecord:null;
 if((viewingPortraitId||viewingEvidenceId)&&!['closePortrait','portraitNoop'].includes(action))return;
 perform(action,id,el);
 // Routes and opened evidence announce their new heading to keyboard/screen reader users.
 if(returnRecord&&pane==='archive'){
  const row=Array.from(root.querySelectorAll('.archive-results button.evidence-row')).find(button=>button.dataset.id===returnRecord);
  if(row){row.focus({preventScroll:true});row.scrollIntoView?.({block:'nearest'});return;}
 }
 if(pane!==oldPane){const heading=root.querySelector('h2');if(heading){heading.setAttribute('tabindex','-1');heading.focus({preventScroll:true})}}
 else if(!document.contains(el)){
  const successor=[...document.querySelectorAll('[data-action]')].find(n=>n.dataset.action===action&&n.dataset.id===id);
  successor?.focus({preventScroll:true});
 }
});
document.addEventListener('keydown',event=>{
 if(!viewingPortraitId&&!viewingEvidenceId)return;
 if(event.key==='Escape'){event.preventDefault?.();perform('closePortrait',viewingPortraitId||viewingEvidenceId);return}
 if(event.key==='Tab'){const list=[...root.querySelectorAll('.dt-image-dialog button:not(:disabled),.dt-image-dialog [tabindex="0"]')];if(list.length){event.preventDefault?.();const i=list.indexOf(document.activeElement);list[(i+(event.shiftKey?-1:1)+list.length)%list.length].focus()}}
});
document.addEventListener('change',async event=>{
 if(event.target?.id!=='investigatorPortraitFile')return;
 const file=event.target.files?.[0];if(!file)return;
 const slot=activeProfileId;
 try{
   const photo=await localPortraitToWebP(file);
   if(activeProfileId!==slot)throw Error('Investigator changed before photo was saved');
   Identity.updateProfile(localStorage,slot,{portraitDataUrl:photo,avatarId:'portrait'});
   showToast('Personal photo added to this investigator.');render();
 }catch(e){fail(e)}
});
document.addEventListener('change',event=>{const t=event.target;const focusAnchor=captureControlFocus(t,document);try{
 if(t.id==='dateFormat'&&DATE_CHOICES.some(([id])=>id===t.value))updateDisplayPrefs({date:t.value});
  if(t.id==='timeFormat'&&TIME_CHOICES.some(([id])=>id===t.value))updateDisplayPrefs({time:t.value});
  if(t.id==='showGuidance')updateDisplayPrefs({helpOpen:t.checked});
  if(t.id==='largeReadingText')updateDisplayPrefs({largeText:t.checked});
  if(t.id==='highContrastMode')updateDisplayPrefs({highContrast:t.checked});
  if(t.dataset.showcase){const p=profileRecord(),next=t.checked?[...p.showcasedBadgeIds,t.dataset.showcase]:p.showcasedBadgeIds.filter(id=>id!==t.dataset.showcase);Identity.setShowcasedBadges(localStorage,activeProfileId,next);showToast('Share card badge pins updated.');render()}
  if(t.id==='boardThreadColor'&&Object.hasOwn(THREAD_COLORS,t.value)){boardColor=t.value;render()}
  if(t.id==='compareA'){compareA=t.value;compareOpen=false}
  if(t.id==='compareB'){compareB=t.value;compareOpen=false}
  if(t.id==='typeFilter'){recordType=t.value;render()}
 if(t.id==='sortFilter'){sortOrder=t.value;render()}
 if(t.id==='folderFilter'){folderFilter=t.value;render()}
 if(t.dataset.personmark){change({...state,personMarks:{...state.personMarks,[t.dataset.personmark]:t.value}})}
 if(t.classList.contains('answer')){if(conclusionReview(pack,state,truth).accepted)throw Error('Accepted deductions are locked.');resultMessage='';if(t.value===''){if(!pack.questions.some(q=>q.id===t.dataset.question))throw Error('Unknown deduction');const answers={...state.answers};delete answers[t.dataset.question];change({...state,answers})}else change(E.setAnswer(pack,state,t.dataset.question,t.value))}
 if(t.dataset.cite){resultMessage='';const id=t.dataset.cite;change(E.setCited(pack,state,t.checked?[...state.cited,id]:state.cited.filter(x=>x!==id)))}
 }catch(e){fail(e)}finally{restoreControlFocus(document,focusAnchor)}});
document.addEventListener('toggle',event=>{const target=event.target;if(target?.dataset?.help==='1'){
  const hint=target.querySelector?.('.guidance-hint');if(hint)hint.textContent=target.open?'Tap to hide':'Tap to show';
  if(displayPrefs.helpOpen!==target.open){displayPrefs={...displayPrefs,helpOpen:target.open};localStorage.setItem(DISPLAY_KEY_PREFIX+activeProfileId,JSON.stringify(displayPrefs))}
}},true);
document.addEventListener('input',event=>{const t=event.target;if(t.id==='recordSearch'){query=t.value;const cursor=t.selectionStart;render();const n=document.getElementById('recordSearch');n?.focus();n?.setSelectionRange(cursor,cursor)}
 if(unreadableCase||cloudBusy)return;
 if(t.id==='notes') {state={...state,notes:t.value};const links=document.getElementById('noteRecordLinks');if(links)links.innerHTML=noteLinkMarkup();try{persistCase()}catch(e){/* preserve typed text and focus so Export Save can rescue it */}}
 if(t.id==='timelineNotes'){state={...state,timelineNotes:t.value};try{persistCase()}catch(e){/* preserve typed text and focus so Export Save can rescue it */}}
});
document.getElementById('exportBtn').addEventListener('click',()=>{if(unreadableCase){fail(Error('Use Settings to export the existing investigator backup; the unreadable case cannot be exported as a fresh save.'));return}if(!pack){fail(Error('Open an installed case before exporting a case-only save. Use Settings for investigator backups.'));return}void downloadInvestigatorJSON(E.exportSave(state),`${pack.id}-detective-save.json`).then(()=>{showToast('Case save exported.');render()}).catch(fail)});
document.getElementById('importBtn').addEventListener('click',()=>{if(!pack){fail(Error('Install a case first, then import its save.'));return}document.getElementById('importFile').click()});
document.getElementById('importFile').addEventListener('change',async event=>{const file=event.target.files?.[0];if(!file)return;if(savePending||unreadableCase){fail(Error('Use Settings investigator recovery for unreadable saves, or retry saving current progress first.'));event.target.value='';return}if(!pack){fail(Error('No installed case selected'));return}try{const recovered=E.restoreSave(pack,await file.text());if(!confirm('Restore this save? Current unsaved-overwrite progress will be replaced.'))return;state=recovered;pane=recovered.lastView||'overview';pickedRecord=recovered.lastRecordId;change(state,'Backup restored.');if(state.solved)reconcileExistingAwards()}catch(e){fail(e)}event.target.value=''});
/* B26: install is a committed IndexedDB operation; selection/save state is separate.
 * A missing IDB backend is an explicit error, never a fake durable in-memory install.
 */
async function syncLibrary(first=false){
 if(savePending||unreadableCase)return false;
 libraryBusy=true;libraryStatus=first?'Loading installed cases…':'Refreshing local case library…';render();
 try{
  if(!workspace){
   const repository=connected?connected.repository:repositoryFactory();
   workspace=new InstalledCaseWorkspace({
    repository,authorize:connected?.authorize,retainSource:connected?.retainSource,validateInstalled:connected?.validateInstalled,provider:connected?connected.provider:{list:async()=>PUBLISHED_CASES,fetch:async ref=>{
     const url=casePackageURL(ref);
     const response=await fetch(url,{credentials:'omit',cache:'no-store'});
     if(!response.ok)throw Error('Package is not available for download. Import a verified .dtcase.json file instead.');
     const size=Number(response.headers.get('content-length')||0);
     if(size>25_000_000)throw Error('Download exceeds case package limit');
     const data=await response.text();
     if(new TextEncoder().encode(data).byteLength>25_000_000)throw Error('Download exceeds case package limit');
     return data;
    }}
   });
   await workspace.boot();
  }else {if(connected)await workspace.boot();else await workspace.reload();}
  if(connected?.retainSource&&!connected.offline){
   if(!autoCaseUpdates)autoCaseUpdates=createAutomaticCaseUpdates({library:workspace.library,canUpdate:id=>!uiClosed&&!diagnosticsActive&&!cloudBusy&&!savePending&&!unreadableCase&&!portraitBusy&&!autoPanel?.busy&&!automaticSync?.status.busy&&!connected.offline&&document.visibilityState!=='hidden'&&['desktop','casefiles'].includes(pane)&&id!==activeCaseId&&id!==storeSelected&&id!==localStorage.getItem(ACTIVE_CASE_KEY)&&!hasStoredCaseProgress(localStorage,activeProfileId,id)&&!profileRecord().solvedCaseIds.includes(id)});
   const updates=await autoCaseUpdates();if(updates.some(r=>r.status==='UPDATED'))await workspace.reload();
  }
  libraryCards=workspace.snapshot();catalog=libraryCards.filter(c=>c.installed).map(c=>{
   const entry=workspace.getCase(c.id);return {...c,briefing:entry.pack.briefing,records:entry.pack.records.length};
  });
  const requested=localStorage.getItem(ACTIVE_CASE_KEY);
  if(!pack||!workspace.installed.has(activeCaseId)){
   const next=catalog.find(c=>c.id===requested)||null;
   activeCaseId=next?.id||null;
   const entry=next?getCase(next.id):null;
   pack=entry?.pack||null;truth=entry?.truth||null;installedMedia=entry?.media||{};
   key=caseKey();state=loadCaseState();pickedRecord=state?.lastRecordId||null;
   if(!pack){pane=['desktop','casefiles','settings','profile','dispatch'].includes(pane)?pane:'casefiles';localStorage.removeItem(ACTIVE_CASE_KEY)}
  }else{
   // Installed artwork replacement: keep the active state, notes, location and save key.
   const entry=getCase(activeCaseId);pack=entry.pack;truth=entry.truth;installedMedia=entry.media||{};
  }
  reconcileExistingAwards();
  libraryStatus=`${catalog.length} installed of ${libraryCards.length} trusted catalog cases. ${connected?(connected.offline?'Offline mode — installed investigations only.':connected.retainSource?'Connected — offline access verified.':'Connected QA: reopening requires a verified session.'):'Cases are playable offline after installation.'}`;
  return true;
 }catch(e){if(connected){autoCaseUpdates=null;workspace=null;libraryCards=[];catalog=[];activeCaseId=null;pack=null;truth=null;state=null;installedMedia={};key=null;viewingPortraitId=viewingEvidenceId=null;pane='casefiles';}libraryStatus='Case library unavailable: '+(e?.message||String(e));return false;}
 finally{libraryBusy=false;render();flushConnectionRefresh()}
}
async function runSandboxStore(id){
 if(uiClosed||libraryBusy||!connectedStore||connected?.offline)return;
 const offer=id?connectedStore.offer(id):null;
 if(id&&(!offer||!confirm(`Simulate purchase? ${formatStoreOffer(offer)}. No money will be charged.`)))return;
 if(!id&&!confirm('Refresh test purchase records? No money will be charged.'))return;
 libraryBusy=true;libraryStatus='Checking test purchase records…';render();
 try{const result=id?await connectedStore.checkout(id,offer):await connectedStore.restore();if(uiClosed)return;if(await syncLibrary()){showToast(result.status==='verified-owned'?'Test ownership verified. Download is available.':result.status==='cancelled'?'Test purchase cancelled.':result.status==='catalog-refreshed'?'Test purchase records refreshed.':result.status==='no-test-purchases'?'No test purchases to restore.':'Test purchase not confirmed. Refresh ownership before trying again.');render()}}
 catch(e){if(!uiClosed){fail(e);if(connected?.autoFallback)connectionRefreshPending=true}}
 finally{libraryBusy=false;if(!uiClosed){render();flushConnectionRefresh()}}
}
async function installFromCatalog(id,begin=false){
 if(libraryBusy)return;
 if(connected?.offline){fail(Error('Connect to download investigations'));return}
 if(!workspace){fail(Error('Case storage not initialized'));return}
 const entry=libraryCards.find(c=>c.id===id);
 if(!entry||(connected?!connected.info(id)?.owned:entry.access!=='free')){fail(Error('Paid DLC is not available: verified platform purchase is required.'));return}
 const requestRevision=navigationRevision,requestProfile=activeProfileId;
 libraryBusy=true;libraryStatus=guestMode?'Installing and verifying bundled case…':'Downloading and verifying package…';render();
 const unsubscribe=connected?.subscribe(event=>{const status=document.getElementById('connectedTransfer');if(status)status.textContent=`Download attempt ${event.attempt}: ${Math.floor(event.received/event.total*100)}% — verifying before installation`;});
 try{await workspace.install(id);if(await syncLibrary()){if(begin&&pane==='casefiles'&&navigationRevision===requestRevision&&activeProfileId===requestProfile&&workspace.installed.has(id)){selectCase(id);return;}showToast(entry.installed?'Verified case update installed. Investigation progress was preserved.':'Verified case installed. Choose Begin Investigation to open it.');render()}}
 catch(e){libraryBusy=false;libraryStatus='Case download failed. Your existing saves and downloads are unchanged.';fail(e);if(connected?.autoFallback)requestConnectionRefresh()}finally{unsubscribe?.();flushConnectionRefresh()}
}
async function removeInstalledCase(id){
 if(savePending||unreadableCase||!workspace||libraryBusy)return;
 libraryBusy=true;libraryStatus='Removing case download…';render();
 try{await workspace.remove(id);if(activeCaseId===id){activeCaseId=null;pack=null;truth=null;state=null;installedMedia={};key=null;pane='casefiles';localStorage.removeItem(ACTIVE_CASE_KEY)}if(await syncLibrary()){showToast('Case download removed. All investigation progress and earned rewards were preserved.');render()}}
 catch(e){libraryBusy=false;fail(e);flushConnectionRefresh()}
}
document.getElementById('importCaseFile')?.addEventListener('change',async event=>{
 const file=event.target.files?.[0];if(!file)return;
 if(connected||libraryBusy){event.target.value='';return}
 try{
  if(!workspace)throw Error('Case library not ready. Check storage permissions.');
  if(!file.name.endsWith('.dtcase.json')||file.size>25_000_000)throw Error('Select a .dtcase.json file smaller than 25 MB');
  const candidate=libraryCards.find(c=>c.fileRef===file.name&&c.access==='free');
  if(!candidate)throw Error('This package is not in the trusted FREE case catalog');
  libraryBusy=true;await workspace.importFree(candidate.id,await file.text());if(await syncLibrary()){showToast(candidate.installed?'Verified case update installed. Investigation progress was preserved.':'Verified offline case installed. Ready in Case Files.');render();}
 }catch(e){libraryBusy=false;fail(e)}finally{event.target.value=''}
});
function initializeBoot(){
  const layer=document.getElementById('bootLayer');
  if(!layer)return;
  const video=document.getElementById('bootVideo');
  const workstation=document.getElementById('workstationLayout');
  const header=document.getElementById('topBar');
  const skipContent=document.querySelector('.skip-main');
  let done=false;
  const finish=()=>{if(done)return;done=true;if(video?.pause)video.pause();layer.hidden=true;workstation?.removeAttribute('inert');header?.removeAttribute('inert');skipContent?.removeAttribute('inert');(document.querySelector?.('.desktop-app')||skipContent)?.focus?.({preventScroll:true})};
  const reduced=typeof window!=='undefined'&&window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  if(!reduced){workstation?.setAttribute('inert','');header?.setAttribute('inert','');skipContent?.setAttribute('inert','');/* no visible skip button on a short intro */}
  // The short introduction has no visible skip; Tab/Escape and reduced-motion still bypass it.
  video?.addEventListener('ended',finish);
  video?.addEventListener('error',finish);
  document.addEventListener('keydown',event=>{if(done)return;if(event.key==='Escape'){event.preventDefault();finish()}else if(event.key==='Tab'){event.preventDefault();/* no visible skip button on a short intro */}});
  if(reduced){finish();return}
  setTimeout(finish,5500); // Fail-safe for missing media decoder or stalled playback.
  if(video?.play){try{video.playbackRate=1.85;video.play()?.catch?.(finish)}catch(e){finish()}}
  else finish();
}
/* Library readiness is asynchronous; the empty desktop is rendered before IndexedDB read. */
render();
if(guestMode){document.getElementById('importBtn').hidden=true;document.getElementById('saveIndicator').textContent='Guest • local save';}
if(!isolated)initializeBoot();
const ready=syncLibrary(true);
const refreshSaveStatus=()=>{const el=document.getElementById('cloudSyncIndicator');if(!el)return;if(!automaticSync){el.textContent='';return}const s=automaticSync.status;let text='';if(s.state==='authentication-needed')text='Cloud sync needs sign-in';else if(connected?.offline)text='Saved locally • offline';else if(s.state.includes('review-required'))text='Cloud sync needs review';else if(s.state==='waiting-connection')text='Cloud sync waiting for connection';else if(s.busy)text='Checking cloud save…';else if(s.scheduled)text='Automatic cloud saving on';else if(s.routine)text='Automatic cloud saving paused';if(el.textContent!==text)el.textContent=text};
const saveStatusTimer=automaticSync?window.setInterval?.(refreshSaveStatus,1000):null;refreshSaveStatus();
const onVisibility=()=>{if(document.visibilityState==='visible')requestConnectionRefresh()};
const contentTimer=connected?.retainSource?window.setInterval?.(()=>{if(!uiClosed&&!diagnosticsActive&&!libraryBusy&&!cloudBusy&&!savePending&&!unreadableCase&&!portraitBusy&&!autoPanel?.busy&&!automaticSync?.status.busy&&document.visibilityState!=='hidden'&&['desktop','casefiles'].includes(pane)&&!connected.offline)requestConnectionRefresh()},300000):null;
if(connected?.autoFallback){window.addEventListener?.('online',requestConnectionRefresh);window.addEventListener?.('offline',requestConnectionRefresh);document.addEventListener('visibilitychange',onVisibility)}
if(!isolated)window.addEventListener('resize',drawBoardWires);
return {ready,canLeave:()=>!savePending,canDiagnose:()=>!savePending&&!libraryBusy&&!cloudBusy&&!portraitBusy&&!autoPanel?.busy,refreshConnection:()=>uiClosed||diagnosticsActive||libraryBusy||cloudBusy||savePending||unreadableCase?false:syncLibrary(),setDiagnosticsActive:active=>{diagnosticsActive=Boolean(active)},disposeView(){uiClosed=true;if(saveStatusTimer!=null)window.clearInterval?.(saveStatusTimer);if(contentTimer!=null)window.clearInterval?.(contentTimer);autoPanel?.close();window.removeEventListener?.('online',requestConnectionRefresh);window.removeEventListener?.('offline',requestConnectionRefresh);document.removeEventListener('visibilitychange',onVisibility);viewerBinding?.dispose();root.replaceChildren();navRoot.replaceChildren()},getInstalledPack:id=>workspace?.installed.has(id)?getCase(id).pack:null,whenIdle:async()=>{for(let i=0;i<600&&(libraryBusy||cloudBusy||autoPanel?.busy);i++)await new Promise(r=>setTimeout(r,25));if(libraryBusy||cloudBusy||autoPanel?.busy)throw Error('UI fixture operation timed out')}};
}
// UI module is import-only. The authorized entry point owns the single mount.