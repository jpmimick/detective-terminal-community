/* Keyboard continuity across the small, synchronous workstation rerenders.
   Only exact IDs and data attributes are used. We never execute user-provided selectors. */
const IDENTITIES=['id','data-showcase','data-cite','data-personmark','data-question','data-action','data-id'];
export function captureControlFocus(element,doc){
 if(!element||doc?.activeElement!==element)return null;
 for(const attribute of IDENTITIES){
  const value=element.getAttribute?.(attribute);
  if(value!==null&&value!==undefined&&value!==''){
   if(attribute==='data-action')continue; // compound actions require a stable data-id
   return {attribute,value:String(value)};
  }
 }
 if(element.getAttribute?.('name'))return {attribute:'name',value:element.getAttribute('name'),selectedValue:element.value};
 return null;
}
export function restoreControlFocus(doc,anchor){
 if(!anchor)return false;
 let candidates=[];
 try{candidates=doc?.querySelectorAll?.(`[${anchor.attribute}]`)||[]}catch{return false}
 const match=Array.from(candidates).find(e=>e.getAttribute?.(anchor.attribute)===anchor.value&&
  (anchor.selectedValue===undefined||String(e.value)===String(anchor.selectedValue)));
 if(!match||match.disabled||!match.isConnected)return false;
 try{match.focus({preventScroll:true});return true}catch{return false}
}
