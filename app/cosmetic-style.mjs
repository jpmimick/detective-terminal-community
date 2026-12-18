// Trusted local rendering presets; case data never supplies CSS, paths or scripts.
import {platformRewards} from './platform-progress.mjs';
const CLASSIC=Object.freeze({id:'classic',label:'Classic gold',outer:'#dab974',inner:'#927545',surface:'#122936',accent:'#f0c77c'});
const FIELD=Object.freeze({id:'border_quarry_road',label:'Quarry Road Field Frame',outer:'#a4c9b7',inner:'#577f76',surface:'#122936',accent:'#d7f1d9'});
const GALLERY=Object.freeze({id:'theme_bellwether_gallery',label:'Bellwether Gallery Theme',outer:'#d4a5c7',inner:'#986b98',surface:'#292437',accent:'#f2d3ea'});
const SIGNAL=Object.freeze({id:'border_ashwick_signal',label:'Ashwick Signal Frame',outer:'#d5b077',inner:'#8e6751',surface:'#122936',accent:'#f8d8a8'});
const CALDER=Object.freeze({id:'border_calder_ledger',label:'Calder Ledger Frame',outer:'#bac8a0',inner:'#65794a',surface:'#122936',accent:'#e1e9be'});
const ALDER=Object.freeze({id:'border_alder_cove',label:'Atlantic Archive Frame',outer:'#91c9cb',inner:'#3c747e',surface:'#122936',accent:'#c9eced'});
const WINTER=Object.freeze({id:'border_midnight_mischief',label:'Winter Bell Frame',outer:'#dfc99a',inner:'#427d72',surface:'#122936',accent:'#f9e8b7'});
const LANTERN=Object.freeze({id:'border_winter_lantern',label:'Winter Lantern Frame',outer:'#e8b575',inner:'#8d5543',surface:'#122936',accent:'#ffdda8'});
const ANALYST=Object.freeze({id:'border_platform_analyst',label:'Evidence Analyst Frame',outer:'#9cbce8',inner:'#516e99',surface:'#122936',accent:'#d5e6ff'});
export const rewardStyle=(type,id)=>type==='border'&&id===FIELD.id?FIELD:type==='border'&&id===SIGNAL.id?SIGNAL:type==='border'&&id===CALDER.id?CALDER:type==='border'&&id===ALDER.id?ALDER:type==='border'&&id===WINTER.id?WINTER:type==='border'&&id===LANTERN.id?LANTERN:type==='border'&&id===ANALYST.id?ANALYST:type==='theme'&&id===GALLERY.id?GALLERY:null;
export function equippedStyle(profile){
 const theme=rewardStyle('theme',profile?.equippedThemeId)||CLASSIC;
 const border=rewardStyle('border',profile?.equippedBorderId);
 return Object.freeze({...theme,outer:border?.outer||theme.outer,inner:border?.inner||theme.inner,accent:border?.accent||theme.accent});
}
export const cosmeticChoices=profile=> [...(profile?.earnedCaseCosmetics??[]).flatMap(grant=>grant.achievement.rewards),...platformRewards(profile||{})].filter(r=>rewardStyle(r.type,r.id));
export function checkedCosmetic(profile,type,id){
 if(!['theme','border'].includes(type))throw Error('Unknown cosmetic slot');
 if(id===null||id===undefined||id==='classic')return null;
 if(typeof id!=='string'||!rewardStyle(type,id)||!cosmeticChoices(profile).some(r=>r.type===type&&r.id===id))throw Error('Equip only an earned, supported collectible');
 return id;
}
