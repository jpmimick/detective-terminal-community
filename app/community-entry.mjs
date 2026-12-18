import {mountUI} from './ui.mjs';
import {indexedDBCaseRepository} from './case-library.mjs';

export function openCommunity({document,window,storage,indexedDB,fetch}){
  const prefix='dt-community-v1:';
  const localStorage={
    getItem:key=>storage.getItem(prefix+key),
    setItem:(key,value)=>storage.setItem(prefix+key,value),
    removeItem:key=>storage.removeItem(prefix+key),
  };
  return mountUI({document,window,localStorage,fetch,showDiagnostics:false,guestMode:true,
    repositoryFactory:()=>indexedDBCaseRepository({
      indexedDBFactory:indexedDB,databaseName:'detective-terminal-community-v1',
    }),
  });
}

if(typeof document!=='undefined'){
  const fail=error=>{
    const notice=document.createElement('p');
    notice.className='panel error';
    notice.textContent='Could not open the local workstation. Use the local server in README.md and allow browser storage.';
    document.getElementById('app').replaceChildren(notice);
    console.error(error);
  };
  try{
    const ui=openCommunity({document,window,storage:localStorage,indexedDB,fetch:globalThis.fetch.bind(globalThis)});
    ui.ready.catch(fail);
  }catch(error){fail(error)}
}
