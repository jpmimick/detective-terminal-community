// Community build compatibility adapter: download locally, without a native bridge.
export async function saveNativeBlob(blob,name){
 if(!(blob instanceof Blob)||blob.size<1||blob.size>25_000_000)throw Error('Invalid export size');
 if(typeof name!=='string'||!/^[-a-zA-Z0-9_.]{1,140}$/.test(name))throw Error('Invalid export name');
 const url=URL.createObjectURL(blob);
 const link=document.createElement('a');
 link.href=url;link.download=name;link.hidden=true;
 document.body.append(link);
 try{link.click()}finally{link.remove();setTimeout(()=>URL.revokeObjectURL(url),30_000)}
}
