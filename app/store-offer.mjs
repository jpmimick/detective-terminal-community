/* Display-only sandbox pricing. Ownership comes from the verified catalog, never price metadata. */
export function validateStoreOffer(offer,card){
 if(offer==null)return null;
 if(card?.access!=='paid'||offer.sku!==card.priceSku||offer.mode!=='sandbox'||offer.currency!=='USD'||!Number.isSafeInteger(offer.minorUnits)||offer.minorUnits<1||offer.minorUnits>999999||Object.keys(offer).length!==4)throw Error('Invalid sandbox store offer');
 return {sku:offer.sku,mode:'sandbox',currency:'USD',minorUnits:offer.minorUnits};
}
export function formatStoreOffer(offer){return `Test price: $${(offer.minorUnits/100).toFixed(2)} USD · No real purchases`;}
