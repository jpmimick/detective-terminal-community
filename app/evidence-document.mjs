/**
 * Case-document presentation only. Data and assertions belong to the game
 * engine; the document renderer must not fabricate evidence or mark it true.
 */
const LABELS=Object.freeze({
  report:'CASE REPORT',
  photo:'PHOTOGRAPHIC RECORD',
  forensic:'FORENSIC EXAMINATION',
  interview:'ARCHIVED INTERVIEW RECORD',
  digital:'DIGITAL / SYSTEM RECORD',
  physical:'PHYSICAL EVIDENCE',
  correspondence:'ARCHIVED CORRESPONDENCE',
  newspaper:'NEWSPAPER CLIPPING',
  folder:'ARCHIVED FILE COVER'
});
const escapeHtml=value=>String(value??'').replaceAll('&','&amp;')
  .replaceAll('<','&lt;').replaceAll('>','&gt;')
  .replaceAll('"','&quot;').replaceAll("'",'&#39;');

/** Highlight existing speaker labels and archival notes without changing one character of the transcription. */
export function renderInterviewBody(body){
 return String(body??'').split('\n').map(line=>{
  const note=/^(Investigator(?:'s|’s) note|Follow-up requested|Subsequent statement|Review note):/i.exec(line);
  if(note)return `<span class="archive-interview-note"><strong>${escapeHtml(note[0])}</strong>${escapeHtml(line.slice(note[0].length))}</span>`;
  const speaker=/^([\p{Lu}\p{M}][\p{Lu}\p{M} .’'\-]{0,47}):(?=\s|$)/u.exec(line);
  if(speaker)return `<span class="archive-interview-turn"><strong class="archive-interview-speaker">${escapeHtml(speaker[0])}</strong>${escapeHtml(line.slice(speaker[0].length))}</span>`;
  if(/^Statement of /i.test(line))return `<strong class="archive-statement-heading">${escapeHtml(line)}</strong>`;
  return escapeHtml(line);
 }).join('\n');
}

export function renderEvidenceDocument(record,formatDate=(x)=>x,formatBody=(x)=>x){
  if(!record||typeof record!=='object')throw Error('Record required');
  const type=Object.hasOwn(LABELS,record.type)?record.type:'report';
  const label=LABELS[type];
  const date=String(formatDate(record.date??'')??'');
  const body=String(formatBody(record.body??'')??'');
  const raw=String(record.body??'');
  const rawDate=String(record.date??'');
  const source=String(record.source??'');
  const hasPhoto=typeof record.evidenceImage==='string'&&/^\.\/assets\/[a-z0-9/_-]+\.(?:png|jpe?g|webp)$/i.test(record.evidenceImage);
  const original=body!==raw||date!==rawDate?`<details class="archive-original"><summary>Original transcription &amp; recorded date</summary><dl><dt>Recorded date</dt><dd data-original="date">${escapeHtml(rawDate)}</dd></dl><div class="archive-raw" data-original="body">${escapeHtml(raw)}</div></details>`:'';
  return `<article class="case-document case-document--${type} archive-transcription" aria-label="Evidence document ${escapeHtml(record.id)}" data-archive-layout="${type}">
    <header class="case-document-header">
      <div class="case-document-topline"><span>CASE ARCHIVE / DOCUMENT COPY</span><span data-field="id">${escapeHtml(record.id)}</span></div>
      <p class="case-document-kind">${label}</p>
      <h3 data-field="title">${escapeHtml(record.title)}</h3>
      <dl class="case-document-meta"><div><dt>Original source</dt><dd data-field="source">${escapeHtml(source)}</dd></div><div><dt>Record date</dt><dd data-field="date">${escapeHtml(date)}</dd></div></dl>
    </header>
    ${type==='photo'&&!hasPhoto?'<p class="archive-media-notice">Archived description only — no photograph is supplied with this record.</p>':''}
    <div class="case-document-body" data-field="body">${type==='interview'?renderInterviewBody(body):escapeHtml(body)}</div>
    ${original}
    <footer class="case-document-footer"><span>ARCHIVE COPY · TRANSCRIBED RECORD</span><span>${escapeHtml(record.id)} · ${label}</span></footer>
  </article>`;
}

// Only fixed, bundled generic cover art is used here. Case metadata never
// supplies an image path, and no unseen evidence or real photo is previewed.
const COVER_ART=Object.freeze({
 report:['ARC-001_blank_manila_folder.png','REPORT'],
 photo:['ARC-002_blank_photo_mount.png','PHOTO RECORD'],
 forensic:['ARC-004_blank_evidence_tag.png','LAB RECORD'],
 interview:['ARC-007_blank_archival_paper.png','INTERVIEW'],
 digital:['ARC-003_scan_border.png','DATA'],
 physical:['ARC-004_blank_evidence_tag.png','OBJECT'],
 correspondence:['ARC-005_blank_document_envelope.png','LETTER'],
 newspaper:['ARC-007_blank_archival_paper.png','NEWS'],
 folder:['ARC-001_blank_manila_folder.png','FOLDER']
});
export function renderArchiveCover(record){
 const type=Object.hasOwn(COVER_ART,record?.type)?record.type:'report';
 const [,label]=COVER_ART[type];
 return `<span class="evidence-thumb archive-cover archive-cover--${type}" aria-hidden="true"><span class="archive-cover-label">${label}</span></span>`;
}

// Legacy prototype artwork metadata belongs to the authoring archive, not the player UI.
// Legacy installed attachments remain supported until the player chooses Update Case.
// Never alter the stored record or use this helper to rewrite investigative statements.
const LEGACY_ALT=Object.freeze({
 'R-007':'Two parallel tire tracks at a gravel roadside.',
 'R-008':'Service entrance, delivery van and a person in a jacket; facial detail is insufficient.',
 'B-007':'Corridor, covered crate and an apron-wearing person; face obscured.',
 'B-014':'Detail of a compass rim, notch and engraved graduations.'
});
export function archiveImagePresentation(record,formatDate=x=>x){
 const alt=record.evidenceKind==='reconstruction'&&Object.hasOwn(LEGACY_ALT,record.id)?LEGACY_ALT[record.id]:(record.evidenceAlt||record.title||'Evidence attachment');
 // Source and recorded date are already available to the player on this record.
 const caption=[record.source,formatDate(record.date??'')].filter(Boolean).join(' · ')||'Archive attachment';
 return {alt,caption};
}
export function archiveBriefing(pack){
 const text=String(pack?.briefing??'');
 const endings={ 'bw-002':' All institutions, people, and objects in this case are fictional.', 'as-003':' All people, places and institutions in this investigation are fictional.' };
 const suffix=Object.hasOwn(endings,pack?.id)?endings[pack.id]:'';
 return suffix&&text.endsWith(suffix)?text.slice(0,-suffix.length):text;
}
