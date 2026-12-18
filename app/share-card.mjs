/** Spoiler-safe, user-triggered investigator ID image. No private UUID, save data,
 * case titles, case endings, account identifiers, network requests or QR URLs.
 * This is a fictional in-game credential, never an official law-enforcement ID.
 */
import {equippedStyle,checkedCosmetic} from './cosmetic-style.mjs';
import {AVATARS,TITLES,validPortraitURI,titleName} from './profile-identity.mjs';

const xml=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;');
function safeDisplayName(p){
 const s=String(p?.displayName??'').trim();
 if(!s||s.length>64||/[\x00-\x1f\x7f]/.test(s))throw Error('Invalid display name for share card');
 return s;
}
function avatarGraphic(id){
 const shades={silhouette:'#9bc2ba',field:'#dcc493',archive:'#b0bde3',analyst:'#bdca9a'};
 const tone=shades[id];if(!tone)throw Error('Unrecognized avatar');
 const special=id==='field'?'<path d="M175 298h190M205 275h130" stroke="#ffe5b0" stroke-width="12"/>':id==='archive'?'<rect x="206" y="291" width="128" height="34" rx="9" fill="none" stroke="#102733" stroke-width="8"/>':id==='analyst'?'<path d="M211 324h118" stroke="#102733" stroke-width="10"/>':'';
 return `<g aria-hidden="true"><rect x="105" y="168" width="330" height="340" rx="18" fill="#0b1b2a" stroke="#d9ba76" stroke-width="4"/><circle cx="270" cy="323" r="137" fill="#112e3a" stroke="${tone}" stroke-width="3"/><circle cx="270" cy="298" r="61" fill="${tone}"/><path d="M141 423c14-94 77-130 129-130s116 36 129 130" fill="${tone}"/>${special}</g>`;
}
function splitName(name){
 // SVG text doesn't wrap automatically. Break long names at whitespace where possible,
 // and bound line count/font sizes so the export stays printable at mobile widths.
 const words=[...name.split(/\s+/)].filter(Boolean),lines=[];
 let line='';
 for(const word of words){
   const pieces=Array.from(word.matchAll(/.{1,16}/gu),m=>m[0]);
   for(const piece of pieces){if(line && (line+' '+piece).length>16){lines.push(line);line=piece}else line=line?line+' '+piece:piece}
 }
 if(line)lines.push(line);
 return lines.slice(0,4);
}
export function renderPublicInvestigatorCard(profile,{displayTitle='Detective',portraitURI=''}={}){
 const name=safeDisplayName(profile);
 checkedCosmetic(profile,'border',profile.equippedBorderId);checkedCosmetic(profile,'theme',profile.equippedThemeId);
 const style=equippedStyle(profile);
 const accepted=TITLES.find(t=>t.id===profile.equippedTitleId&&Array.isArray(profile.solvedCaseIds)&&profile.solvedCaseIds.length>=t.minClosed);
 if(!accepted||displayTitle!==titleName(profile.equippedTitleId))throw Error('Invalid shared badge title');
 if(!AVATARS.some(a=>a.id===profile.avatarId)&&profile.avatarId!=='portrait')throw Error('Invalid avatar on investigator credential');
 const selected=profile.showcasedBadgeIds??[];
 if(!Array.isArray(selected)||selected.length>3||new Set(selected).size!==selected.length||
    !Array.isArray(profile.achievementBadgeIds)||
    selected.some(id=>!profile.achievementBadgeIds.includes(id)))throw Error('Share card may only show earned case pins');
 const closed=profile.solvedCaseIds;
 if(!Array.isArray(closed)||closed.length>300||closed.some(id=>typeof id!=='string'))throw Error('Invalid case completion count');
 // Optional portrait data is restricted to small, offline WebP payloads; callers cannot
 // inject arbitrary HTML, remote URLs or file:// requests into saved image SVG.
 if(portraitURI && (!/^data:image\/webp;base64,[A-Za-z0-9+/=]+$/.test(portraitURI) || portraitURI.length>400000))
  throw Error('Only a small, offline portrait is allowed on the badge');
 const selectedPortrait=profile.avatarId==='portrait'?(profile.portraitDataUrl||''):'';
 if(selectedPortrait&&!validPortraitURI(selectedPortrait))throw Error('Invalid personal portrait');
 if(profile.avatarId==='portrait'&&!selectedPortrait)throw Error('Personal portrait is missing');
 const effectivePortrait=portraitURI||selectedPortrait;
 if(effectivePortrait&&!validPortraitURI(effectivePortrait))throw Error('Invalid local photo');
 const portraitGraphic=effectivePortrait?`<defs><clipPath id="portraitClip"><rect x="110" y="174" width="320" height="326" rx="14"/></clipPath></defs><g clip-path="url(#portraitClip)"><image href="${xml(effectivePortrait)}" x="110" y="174" width="320" height="326" preserveAspectRatio="xMidYMid slice"/></g><rect x="110" y="174" width="320" height="326" rx="14" fill="none" stroke="#e2bd7c" stroke-width="5"/>`:avatarGraphic(profile.avatarId);
 const lines=splitName(name), widest=Math.max(...lines.map(line=>Array.from(line).length));
 const fontSize=Math.min(lines.length===4?32:lines.length===3?39:lines.length===2?49:66,Math.floor(520/Math.max(1,widest)));
 const baseY=lines.length===4?276:lines.length===3?282:295;
 const leading=lines.length===4?38:fontSize+8;
 const labelLines=lines.map((s,i)=>`<tspan x="515" y="${baseY+i*leading}">${xml(s)}</tspan>`).join('');
 const titleY=lines.length===4?442:lines.length===3?428:lines.length===2?417:410;
 // Three abstract, uniformly styled merit pins: no actual case title, badge ID, ending or spoiler.
 const pins=selected.map((_,i)=>`<g transform="translate(${545+i*65} 604)"><circle r="20" fill="#e5c17e" stroke="#8d6b35" stroke-width="3"/><path d="M0-13L3-4 13-4 5 2 8 12 0 6 -8 12 -5 2 -13-4 -3-4Z" fill="#182d38"/></g>`).join('');
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="675" viewBox="0 0 1200 675" role="img" aria-label="In-game Detective Terminal investigator credential for ${xml(name)}">
 <title>Detective Terminal — investigator ID card for ${xml(name)}</title>
 <rect width="1200" height="675" fill="#071522"/><rect x="25" y="25" width="1150" height="625" rx="20" fill="${style.surface}" stroke="${style.outer}" stroke-width="5"/>
 <rect x="43" y="43" width="1114" height="589" rx="13" fill="none" stroke="${style.inner}" stroke-width="2"/>
 <text x="104" y="119" fill="#f0d9a7" font-family="Georgia,serif" font-size="44" font-weight="bold" letter-spacing="3">DETECTIVE TERMINAL</text>
 <text x="104" y="157" fill="#b2c6c7" font-family="Arial,sans-serif" font-size="20" letter-spacing="3">INVESTIGATIVE WORKSTATION</text>
 <path d="M106 180h988" stroke="#ac956b" stroke-width="2"/>
 ${portraitGraphic}
 <text x="515" y="235" fill="#afc6ca" font-family="Arial,sans-serif" font-size="21" letter-spacing="3">REGISTERED INVESTIGATOR</text>
 <text fill="#fff0d8" font-family="Georgia,serif" font-size="${fontSize}" font-weight="bold">${labelLines}</text>
 <text x="515" y="${titleY}" fill="#b2c6c7" font-family="Arial,sans-serif" font-size="20" letter-spacing="3">EQUIPPED TITLE</text>
 <text x="515" y="${titleY+55}" fill="${style.accent}" font-family="Arial,sans-serif" font-weight="bold" font-size="35" letter-spacing="5">${xml(displayTitle.toUpperCase())}</text>
 <path d="M105 548h989" stroke="#ac956b" stroke-width="2"/>
 <text x="106" y="585" fill="#dfccab" font-family="Arial,sans-serif" font-size="20" letter-spacing="2">IN-GAME INVESTIGATOR CREDENTIAL</text>
 <text x="1092" y="585" text-anchor="end" fill="#dfccab" font-family="Arial,sans-serif" font-size="22">${closed.length} CASE${closed.length===1?'':'S'} CLOSED</text>
 ${pins}
 </svg>`;
 return svg;
}
