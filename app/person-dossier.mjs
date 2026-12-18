/* Fictional case-person dossier presentation. Pure rendering, no state mutation.
 * Do not treat a person's presence in the case, an allegation, or player's
 * hypothesis as proof of involvement. All displayed facts come from case data.
 */
const statuses=['unresolved','possible','doubtful','excluded'];
export function portraitPresentation(person){
 const raw=String(person?.portraitAlt??'');
 const has=Boolean(person?.portraitThumb||person?.portraitFull);
 const name=String(person?.name||'Unnamed person');
 const alt=raw.replace(/^Illustrated fictional archive portrait of /,'Archive portrait of ').replace(/^Fictional noir dossier illustration of /,'Archive portrait of ');
 return {alt:has?(alt||`Archive portrait of ${name}`):`No photograph on file for ${name}`,caption:has?`Person file · ${name}`:'Photograph not on file'};
}

export function renderPersonDossier(person,{escape,portraitThumb,relatedRecords=[],mark='unresolved',formatText=x=>x}={}){
  if(typeof escape!=='function')throw Error('HTML escaping function required');
  const e=escape;
  const p=person||{};
  const status=statuses.includes(mark)?mark:'unresolved';
  const name=e(p.name||'Unnamed person');
  const pid=e(p.id||'unknown');
  const photo=typeof portraitThumb==='string'&&(
     (/^data:image\/(?:webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(portraitThumb)||/^data:image\/svg\+xml,%3Csvg/i.test(portraitThumb)||/^\.\/assets\/[a-z0-9/_-]+\.(?:webp|png|jpe?g)$/i.test(portraitThumb)))
     ?e(portraitThumb):'';
  const portrait=photo?`<img class="case-person-photo" src="${photo}" alt="${e(portraitPresentation(p).alt)}" loading="lazy">`:
     `<div class="case-person-photo case-person-photo--missing" aria-label="Portrait unavailable">PHOTO NOT ON FILE</div>`;
  const records=relatedRecords.map(r=>`<button class="case-person-record" data-action="open" data-id="${e(r.id)}"><span class="case-person-record-id">${e(r.id)}</span><span>${e(r.title)}</span></button>`).join('')||`<p class="case-person-empty">No connected records are currently accessible. Review the archive as you investigate.</p>`;
  return `<article class="case-person-file" aria-label="Person dossier: ${name}">
    <div class="case-person-file-bar"><span>PERSON FILE <b>${pid.toUpperCase()}</b></span><span>INVESTIGATION ARCHIVE</span></div>
    <div class="case-person-top">
      <div class="case-person-main">
        <p class="case-person-label">Identity / role in case</p>
        <h3>${name}</h3>
        <p class="case-person-role">${e(p.role||'Role not recorded')}</p>
        <p class="case-person-identifying">${e(p.detail||'No identifying detail recorded.')}</p>
        <div class="case-person-section"><h4>Recorded connection</h4><p>${e(formatText(p.connection||'No connection recorded.'))}</p></div>
      </div>
      <button class="case-person-photo-button" id="openPortrait-${pid}" data-action="openPortrait" data-id="${pid}" aria-label="Enlarge portrait of ${name}">${portrait}<span>VIEW PORTRAIT</span></button>
    </div>
    <div class="case-person-section case-person-statement"><h4>Recorded statement / alibi</h4><p>${e(formatText(p.alibi||'No statement available in case file.'))}</p><small>Statement is an assertion in the file, not independently confirmed fact.</small></div>
    <div class="case-person-section case-person-workspace"><label for="person-status-${pid}">Your working assessment — not a verdict</label><select id="person-status-${pid}" data-personmark="${pid}">${statuses.map(v=>`<option value="${v}"${v===status?' selected':''}>${v}</option>`).join('')}</select></div>
    <section class="case-person-section case-person-records" aria-label="Available records connected to ${name}"><h4>Available connected records <span>(${relatedRecords.length})</span></h4>${records}</section>
  </article>`;
}
